/** What a model may be asked for; the rest is recognised by rules only. */
export const MODEL_ENTITIES = ['units', 'bookings', 'transactions', 'inventory', 'clients', 'staff'] as const;
export const ENTITIES = [...MODEL_ENTITIES, 'categories', 'plans', 'rates'] as const;
export type Entity = (typeof ENTITIES)[number];

/** Known column titles (Russian, Ukrainian, English), written without punctuation. */
const TITLES: Record<Entity, Record<string, string[]>> = {
  units: {
    name: [
      'название',
      'назва',
      'объект',
      'обект',
      'обєкт',
      'квартира',
      'апартаменты',
      'апартамент',
      'name',
      'property',
      'unit',
      'apartment',
      'listing',
      'property name',
      'unit name',
      'название объекта',
      'номер квартиры',
    ],
    groupName: ['здание', 'дом', 'жк', 'комплекс', 'группа', 'building', 'group', 'complex', 'group name', 'будинок'],
    officialAddress: ['адрес', 'адреса', 'address', 'official address', 'улица'],
    basePrice: [
      'цена',
      'ціна',
      'цена за ночь',
      'цена за сутки',
      'стоимость ночи',
      'тариф',
      'price',
      'base price',
      'nightly rate',
      'rate',
      'сутки',
    ],
    cleaningFee: ['уборка', 'стоимость уборки', 'cleaning', 'cleaning fee', 'прибирання'],
    maxGuests: ['гостей', 'вместимость', 'макс гостей', 'max guests', 'capacity', 'guests', 'спальных мест', 'количество гостей'],
    bedrooms: ['спален', 'комнат', 'комнаты', 'спальни', 'bedrooms', 'rooms', 'кімнат'],
    wifiSsid: ['wifi', 'wi fi', 'вайфай', 'вай фай', 'сеть', 'wifi ssid', 'wifi name', 'имя wifi', 'сеть wifi'],
    wifiPassword: ['пароль', 'пароль wifi', 'пароль wi fi', 'wifi password', 'wi fi password', 'password'],
    accessCodes: [
      'код',
      'коды',
      'код двери',
      'код домофона',
      'домофон',
      'ключи',
      'сейф',
      'access code',
      'access codes',
      'door code',
      'код замка',
      'доступ',
    ],
    airbnbUrl: ['airbnb', 'ссылка airbnb', 'airbnb link', 'airbnb url'],
    bookingUrl: ['booking', 'ссылка booking', 'booking link', 'booking url', 'booking com'],
    notes: ['примечание', 'примечания', 'заметки', 'комментарий', 'notes', 'comment', 'примітки'],
  },
  bookings: {
    unit: [
      'объект',
      'обєкт',
      'квартира',
      'апартаменты',
      'апартамент',
      'номер',
      'property',
      'unit',
      'apartment',
      'listing',
      'room',
      'unit type',
      'property name',
      'объявление',
      'адрес',
      'помешкання',
    ],
    guestName: [
      'гость',
      'гість',
      'имя',
      'фио',
      'клиент',
      'клієнт',
      'имя гостя',
      'guest',
      'guest name',
      'guest name s',
      'booked by',
      'booker name',
      'name',
      'client',
      'гости',
      'піб',
      'арендатор',
    ],
    guestPhone: ['телефон', 'номер телефона', 'phone', 'phone number', 'contact', 'контакт', 'контакты', 'тел', 'моб'],
    startDate: [
      'заезд',
      'заїзд',
      'дата заезда',
      'дата заїзду',
      'начало',
      'с',
      'от',
      'check in',
      'checkin',
      'start date',
      'arrival',
      'from',
      'дата начала',
      'прибытие',
      'въезд',
    ],
    endDate: [
      'выезд',
      'виїзд',
      'дата выезда',
      'дата виїзду',
      'конец',
      'по',
      'до',
      'check out',
      'checkout',
      'end date',
      'departure',
      'to',
      'дата окончания',
      'отъезд',
    ],
    nights: [
      'ночей',
      'ночи',
      'кол во ночей',
      'количество ночей',
      'суток',
      'дней',
      'nights',
      'of nights',
      'duration nights',
      'duration',
      'доби',
      'діб',
    ],
    price: [
      'сумма',
      'сума',
      'цена',
      'ціна',
      'стоимость',
      'вартість',
      'итого',
      'всего',
      'оплата',
      'price',
      'total',
      'amount',
      'earnings',
      'gross earnings',
      'total price',
      'final amount',
      'original amount',
      'доход',
    ],
    paid: ['оплачено', 'предоплата', 'аванс', 'внесено', 'paid', 'prepaid', 'deposit', 'задаток', 'сплачено'],
    commission: ['комиссия', 'комісія', 'commission', 'commission amount', 'service fee', 'host fee'],
    currency: ['валюта', 'currency'],
    source: ['источник', 'джерело', 'площадка', 'канал', 'откуда', 'source', 'channel', 'platform', 'сайт'],
    status: ['статус', 'status', 'состояние'],
    guests: [
      'гостей',
      'кол во гостей',
      'количество гостей',
      'человек',
      'people',
      'of guests',
      'number of guests',
      'of adults',
      'persons',
      'чел',
    ],
    externalRef: [
      'номер брони',
      'код',
      'код подтверждения',
      'confirmation code',
      'reservation number',
      'book number',
      'booking number',
      'номер бронирования',
    ],
    description: ['примечание', 'примечания', 'комментарий', 'заметки', 'notes', 'comment', 'remarks', 'примітки'],
  },
  transactions: {
    date: [
      'дата',
      'date',
      'дата операции',
      'день',
      'число',
      'дата платежа',
      'payment date',
      'transaction date',
      'cost date',
      'дата расхода',
    ],
    month: ['месяц', 'month', 'місяць'],
    group: [
      'appartment level 1',
      'apartment level 1',
      'объект 1',
      'объект уровень 1',
      'квартира 1',
      'квартира уровень 1',
      'property 1',
      'property level 1',
      'unit 1',
      'unit level 1',
      'группа объектов',
      'здание',
      'дом',
      'жк',
      'комплекс',
      'building',
      'complex',
    ],
    unit: [
      'appartment level 2',
      'apartment level 2',
      'объект 2',
      'объект уровень 2',
      'квартира 2',
      'квартира уровень 2',
      'property 2',
      'property level 2',
      'unit 2',
      'unit level 2',
      'объект',
      'обєкт',
      'квартира',
      'апартаменты',
      'property',
      'unit',
      'apartment',
      'listing',
      'адрес',
    ],
    // Before `amount`: "Amount Input, UAH" is not a plain amount.
    income: [
      'доход',
      'дохід',
      'приход',
      'прибуток',
      'поступление',
      'поступления',
      'income',
      'credit',
      'выручка',
      'надходження',
      'amount input',
      'input',
    ],
    expense: ['расход', 'витрата', 'витрати', 'расходы', 'трата', 'expense', 'debit', 'затраты', 'списание', 'amount output', 'output'],
    amount: ['сумма', 'сума', 'amount', 'total', 'стоимость', 'цена', 'итого', 'оплата', 'paid out'],
    type: ['тип', 'type', 'вид', 'вид операции'],
    currency: ['валюта', 'currency'],
    rate: ['курс', 'курс валюты', 'exchange rate'],
    category: [
      'категория',
      'статья 1',
      'статья уровень 1',
      'категория 1',
      'категория уровень 1',
      'item 1',
      'item level 1',
      'category 1',
      'category level 1',
      'категорія',
      'статья',
      'стаття',
      'category',
      'раздел',
      'статья расходов',
      'item of p l level 1',
      'item of p l',
    ],
    subCategory: [
      'подкатегория',
      'статья 2',
      'статья уровень 2',
      'категория 2',
      'категория уровень 2',
      'item 2',
      'item level 2',
      'category 2',
      'category level 2',
      'підкатегорія',
      'подстатья',
      'subcategory',
      'sub category',
      'item of p l level 2',
    ],
    accountable: ['accountable user', 'accountable', 'подотчетное лицо', 'подотчет', 'ответственный', 'кто платил', 'кто потратил'],
    worker: ['исполнитель', 'сотрудник', 'уборщица', 'кто убирал', 'worker', 'cleaner'],
    oneOff: ['unique ind', 'unique', 'разовый', 'разовый расход', 'one off'],
    description: [
      'описание',
      'опис',
      'назначение',
      'комментарий',
      'наименование',
      'товар',
      'что',
      'description',
      'details',
      'comment',
      'notes',
      'примечание',
      'за что',
      'название',
    ],
    // Written by the rules below, never read from a column.
    internal: [],
    account: [],
    note: [],
  },
  inventory: {
    name: [
      'название',
      'назва',
      'наименование',
      'найменування',
      'товар',
      'предмет',
      'инвентарь',
      'item',
      'name',
      'item name',
      'позиция',
      'что',
    ],
    category: ['категория', 'категорія', 'раздел', 'группа', 'category'],
    quantity: ['количество', 'кількість', 'кол во', 'остаток', 'залишок', 'шт', 'quantity', 'qty', 'stock', 'в наличии', 'кол'],
    minQuantity: ['минимум', 'мин остаток', 'min', 'minimum', 'min quantity', 'мінімум'],
    measure: ['ед', 'единица', 'ед изм', 'единица измерения', 'unit of measure', 'од'],
    price: ['цена', 'ціна', 'стоимость', 'price', 'cost', 'цена за шт'],
    unit: ['объект', 'обєкт', 'квартира', 'апартаменты', 'property', 'apartment', 'где', 'место'],
  },
  clients: {
    name: [
      'имя',
      'фио',
      'клиент',
      'клієнт',
      'гость',
      'гість',
      'name',
      'guest',
      'client',
      'full name',
      'піб',
      'імя',
      'имя гостя',
      'guest name',
    ],
    phoneNumber: ['телефон', 'номер телефона', 'phone', 'phone number', 'тел', 'моб', 'whatsapp', 'контакт', 'mobile'],
    email: ['почта', 'email', 'e mail', 'эл почта', 'пошта', 'mail'],
    country: ['страна', 'країна', 'country', 'город', 'гражданство'],
    notes: ['примечание', 'комментарий', 'заметки', 'notes', 'comment', 'примечания', 'примітки'],
  },
  staff: {
    name: ['имя', 'фио', 'сотрудник', 'name', 'employee', 'працівник', 'піб', 'работник', 'full name'],
    role: ['должность', 'роль', 'role', 'position', 'посада', 'обязанности', 'job'],
    phone: ['телефон', 'phone', 'тел', 'моб', 'номер телефона', 'phone number'],
    email: ['почта', 'email', 'e mail', 'пошта'],
    payRate: ['ставка', 'зарплата', 'оплата', 'оклад', 'salary', 'rate', 'pay', 'за уборку'],
  },
  // These come from hierarchies, reports and rate tables (books.ts), not from titled columns.
  categories: { name: [], type: [], section: [], subs: [] },
  plans: { month: [], category: [], type: [], section: [], plan: [], fact: [], currency: [], note: [] },
  rates: { date: [], code: [], perUsd: [] },
};
export const FIELDS = Object.fromEntries(ENTITIES.map((e) => [e, Object.keys(TITLES[e])])) as Record<Entity, string[]>;

const ENOUGH: Record<Entity, (f: Set<string>) => boolean> = {
  bookings: (f) => f.has('startDate') && (f.has('endDate') || f.has('nights')),
  transactions: (f) => f.has('date') && (f.has('amount') || f.has('income') || f.has('expense')) && !f.has('startDate'),
  inventory: (f) => f.has('name') && f.has('quantity'),
  staff: (f) => f.has('name') && (f.has('role') || f.has('payRate')),
  clients: (f) => f.has('name') && (f.has('phoneNumber') || f.has('email')),
  categories: () => false,
  plans: () => false,
  rates: () => false,
  units: (f) =>
    f.has('name') &&
    ['officialAddress', 'basePrice', 'wifiSsid', 'accessCodes', 'maxGuests', 'bedrooms', 'airbnbUrl', 'bookingUrl', 'groupName'].some((x) =>
      f.has(x),
    ),
};

export const title = (v: string) =>
  v
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export interface Mapping {
  entity: Entity;
  headerRow: number;
  columns: Record<string, number>;
  /** Share of titled columns that were understood. */
  confidence: number;
}

export function mapRow(row: string[], entity: Entity): Record<string, number> {
  const heads = row.map(title);
  const columns: Record<string, number> = {};
  const taken = new Set<number>();
  // Exact titles first; then titles that begin with a known one ("Сумма, грн").
  for (const exact of [true, false]) {
    for (const [field, names] of Object.entries(TITLES[entity])) {
      if (field in columns) continue;
      const at = heads.findIndex(
        (h, i) => h && !taken.has(i) && names.some((n) => (exact ? h === n : n.length > 3 && h.startsWith(`${n} `))),
      );
      if (at >= 0) {
        columns[field] = at;
        taken.add(at);
      }
    }
  }
  return columns;
}

/** Recognises an ordinary table by its titles, without a model. */
export function detect(rows: string[][]): Mapping | null {
  let best: (Mapping & { score: number }) | null = null;
  for (let r = 0; r < Math.min(rows.length - 1, 15); r++) {
    const titled = rows[r].filter((c) => c && !/^[\d\s.,:/-]+$/.test(c)).length;
    if (titled < 2) continue;
    for (const entity of MODEL_ENTITIES) {
      const columns = mapRow(rows[r], entity);
      const found = new Set(Object.keys(columns));
      if (!ENOUGH[entity](found)) continue;
      const confidence = found.size / titled;
      const score = found.size + confidence + (entity === 'bookings' ? 1.5 : 0);
      if (!best || score > best.score) best = { entity, headerRow: r, columns, confidence, score };
    }
  }
  if (!best) return null;
  const { score: _s, ...mapping } = best;
  return mapping;
}

export function applyMapping(rows: string[][], m: Pick<Mapping, 'headerRow' | 'columns'>): Record<string, string>[] {
  return rows.slice(m.headerRow + 1).map((row) => Object.fromEntries(Object.entries(m.columns).map(([field, i]) => [field, row[i] ?? ''])));
}
