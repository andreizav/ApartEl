import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import puppeteer from 'puppeteer-extra';
import StealthPlugin from 'puppeteer-extra-plugin-stealth';

puppeteer.use(StealthPlugin());

function isPrivateIp(address: string): boolean {
  const family = isIP(address);
  if (family === 4) {
    const parts = address.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (family === 6) {
    const lower = address.toLowerCase();
    return (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fc') ||
      lower.startsWith('fd') ||
      lower.startsWith('fe80') ||
      lower.startsWith('::ffff:127.') ||
      lower.startsWith('::ffff:10.') ||
      lower.startsWith('::ffff:192.168.') ||
      lower.startsWith('::ffff:169.254.')
    );
  }
  return true;
}

@Injectable()
export class ScraperService {
  private readonly logger = new Logger(ScraperService.name);

  async validateExternalUrl(rawUrl: string): Promise<string> {
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new BadRequestException('Invalid URL format');
    }

    if (parsed.protocol !== 'https:') {
      throw new BadRequestException('Only HTTPS URLs are allowed');
    }
    if (parsed.username || parsed.password) {
      throw new BadRequestException('URL credentials are not allowed');
    }

    const hostname = parsed.hostname.toLowerCase();
    if (
      hostname === 'localhost' ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      isIP(hostname) !== 0
    ) {
      throw new BadRequestException('Private or direct-IP URLs are not allowed');
    }

    let records: { address: string }[];
    try {
      records = await lookup(hostname, { all: true });
    } catch {
      throw new BadRequestException('Could not resolve target hostname');
    }

    if (!records.length || records.some((r) => isPrivateIp(r.address))) {
      throw new BadRequestException('Target host resolves to a restricted network');
    }

    return parsed.toString();
  }

  async scrape(url: string): Promise<{ title: string; image: string }> {
    const safeUrl = await this.validateExternalUrl(url);
    this.logger.log(`Scraping listing URL: ${new URL(safeUrl).hostname}`);

    let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
    try {
      browser = await (puppeteer as any).launch({
        headless: true,
        executablePath: process.env['PUPPETEER_EXECUTABLE_PATH'] || undefined,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
          '--disable-gpu',
          '--window-size=1920,1080',
        ],
      });
      const page = await browser!.newPage();
      await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-US,en;q=0.9' });
      await page.goto(safeUrl, { waitUntil: 'networkidle2', timeout: 45000 });

      const data = await page.evaluate(() => {
        const getMeta = (p: string) =>
          document
            .querySelector(`meta[property="${p}"], meta[name="${p}"]`)
            ?.getAttribute('content');

        const airbnbTitle = document.querySelector(
          'h1[elementtiming="LCP-target"], h1#title_0, [data-testid="listing-title"]',
        )?.textContent;
        const bookingTitle = document.querySelector(
          'h1#hp_hotel_name, .pp-header__title, [data-testid="property-name"]',
        )?.textContent;

        let title =
          airbnbTitle ||
          bookingTitle ||
          getMeta('og:title') ||
          getMeta('twitter:title') ||
          '';

        if (title) {
          title = title
            .replace(/\s*-\s*Airbnb.*/gi, '')
            .replace(/\s*-\s*Booking\.com.*/gi, '')
            .replace(/,\s*Booking\.com.*/gi, '')
            .trim();
        }
        if (!title || title.length < 3) title = document.title;

        let image = getMeta('og:image') || getMeta('twitter:image') || '';
        if (!image) {
          image =
            document
              .querySelector('img[data-original-uri], [data-testid="pdp-gallery-image-0"] img')
              ?.getAttribute('src') ||
            document
              .querySelector('.bh-photo-grid-item img, .hotel_main_content img')
              ?.getAttribute('src') ||
            '';
        }

        return { title, image };
      });

      return { title: data.title || '', image: data.image || '' };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`Error scraping URL: ${msg}`);
      throw new InternalServerErrorException('Failed to fetch listing details');
    } finally {
      if (browser) {
        await browser.close();
      }
    }
  }
}
