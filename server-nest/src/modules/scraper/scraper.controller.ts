import {
  BadRequestException,
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ScraperService } from './scraper.service';
import { AuthGuard } from '../auth/auth.guard';

@Controller('scraper')
@UseGuards(AuthGuard)
export class ScraperController {
  constructor(private readonly scraperService: ScraperService) {}

  @Get()
  async scrape(@Query('url') url: string) {
    if (!url || !url.trim()) {
      throw new BadRequestException('URL is required');
    }
    return this.scraperService.scrape(url.trim());
  }
}
