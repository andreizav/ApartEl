import { Injectable, signal } from '@angular/core';

export type AppLang = 'ru' | 'en';

const STORAGE_KEY = 'apartel_lang';

const DICT = {
  ru: {
    overview: 'Обзор',
    calendar: 'Календарь',
    properties: 'Объекты',
    requests: 'Запросы',
    team: 'Команда',
    finance: 'Финансы',
    settings: 'Настройки',
    signOut: 'Выйти',
    login: 'Вход',
    register: 'Новый аккаунт',
    email: 'Эл. почта',
    password: 'Пароль',
    orgName: 'Название организации',
    signInBtn: 'Войти',
    createAccountBtn: 'Создать рабочую область',
    rememberMe: 'Запомнить почту',
    dbConnected: 'База данных подключена',
    dbOffline: 'Нет связи с сервером',
    checking: 'Проверка...',
    units: 'Юниты',
    channels: 'Каналы и iCal',
    inventory: 'Инвентарь',
    requestsQueue: 'Очередь запросов',
    guestsChats: 'Гости и чаты',
    newRequest: 'Новый запрос',
    newBooking: 'Новая бронь',
    addProperty: 'Добавить объект',
    save: 'Сохранить',
    cancel: 'Отмена',
    delete: 'Удалить',
    edit: 'Изменить',
    search: 'Поиск...',
    open: 'Открытые',
    inProgress: 'В работе',
    resolved: 'Решённые',
    all: 'Все',
    archived: 'Архив',
    inquiry: 'Обращение',
    cleaning: 'Уборка',
    maintenance: 'Ремонт',
    checkin: 'Заезд',
    other: 'Другое',
    low: 'Низкий',
    normal: 'Обычный',
    high: 'Высокий',
    urgent: 'Срочный',
    revenue: 'Доход',
    expenses: 'Расход',
    netProfit: 'Чистая прибыль',
    margin: 'Маржа',
    occupancy: 'Загрузка',
    openRequests: 'Открытые запросы',
    todayMoves: 'Сегодня',
    arrivals: 'Заезды',
    departures: 'Выезды',
    emptyTitle: 'Рабочая область пуста',
    emptyHint: 'Добавьте первый объект или создайте запрос, чтобы начать работу.',
    syncTelegram: 'Синхр. Telegram',
    syncChannels: 'Синхронизировать',
    today: 'Сегодня',
    light: 'Светлая',
    dark: 'Тёмная',
    month: 'Месяц',
    year: 'Год',
    allTime: 'Всё время',
    confirmClear: 'Удалить все данные рабочей области? Это действие необратимо.',
    copied: 'Скопировано',
    saved: 'Сохранено',
  },
  en: {
    overview: 'Overview',
    calendar: 'Calendar',
    properties: 'Properties',
    requests: 'Requests',
    team: 'Team',
    finance: 'Finance',
    settings: 'Settings',
    signOut: 'Sign Out',
    login: 'Sign In',
    register: 'Create Account',
    email: 'Email',
    password: 'Password',
    orgName: 'Organization Name',
    signInBtn: 'Sign In',
    createAccountBtn: 'Create Workspace',
    rememberMe: 'Remember email',
    dbConnected: 'Database connected',
    dbOffline: 'Server unreachable',
    checking: 'Checking...',
    units: 'Units',
    channels: 'Channels & iCal',
    inventory: 'Inventory',
    requestsQueue: 'Requests',
    guestsChats: 'Guests & Chats',
    newRequest: 'New Request',
    newBooking: 'New Booking',
    addProperty: 'Add Property',
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    edit: 'Edit',
    search: 'Search...',
    open: 'Open',
    inProgress: 'In Progress',
    resolved: 'Resolved',
    all: 'All',
    archived: 'Archived',
    inquiry: 'Inquiry',
    cleaning: 'Cleaning',
    maintenance: 'Maintenance',
    checkin: 'Check-in',
    other: 'Other',
    low: 'Low',
    normal: 'Normal',
    high: 'High',
    urgent: 'Urgent',
    revenue: 'Revenue',
    expenses: 'Expenses',
    netProfit: 'Net Profit',
    margin: 'Margin',
    occupancy: 'Occupancy',
    openRequests: 'Open Requests',
    todayMoves: 'Today',
    arrivals: 'Arrivals',
    departures: 'Departures',
    emptyTitle: 'Your workspace is empty',
    emptyHint: 'Add your first property or create a request to get started.',
    syncTelegram: 'Sync Telegram',
    syncChannels: 'Sync Now',
    today: 'Today',
    light: 'Light',
    dark: 'Dark',
    month: 'Month',
    year: 'Year',
    allTime: 'All Time',
    confirmClear: 'Clear all workspace data? This action cannot be undone.',
    copied: 'Copied',
    saved: 'Saved',
  },
} as const;

export type I18nKey = keyof (typeof DICT)['ru'];

@Injectable({ providedIn: 'root' })
export class I18nService {
  readonly lang = signal<AppLang>(this.readInitial());

  private readInitial(): AppLang {
    if (typeof localStorage === 'undefined') return 'ru';
    return localStorage.getItem(STORAGE_KEY) === 'en' ? 'en' : 'ru';
  }

  toggle(): void {
    this.setLang(this.lang() === 'ru' ? 'en' : 'ru');
  }

  setLang(next: AppLang): void {
    this.lang.set(next);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, next);
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next;
    }
  }

  t(key: I18nKey): string {
    return DICT[this.lang()][key];
  }
}
