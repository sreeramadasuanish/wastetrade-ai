import { obsolete } from './readQueue';
import axios from 'axios';
import type { ErrorResponse } from '../types/api';

const TOKEN_STORAGE_KEY = 'wastetrade_access_token';

export const API_BASE_URL =
  (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ||
  'http://localhost:8080';

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function getStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string): void {
  profileRevision = undefined;
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    window.sessionStorage.removeItem('wt.calendar.seen');
    window.sessionStorage.removeItem('wt.reading.language');
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

export function clearStoredToken(): void {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    window.sessionStorage.removeItem('wt.calendar.seen');
    window.sessionStorage.removeItem('wt.reading.language');
  } catch {
    // Ignore storage errors
  }
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 10000,
  headers: {
    Accept: 'application/json',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
    if (combineCalendar && config.method === "get" &&
        ((location.pathname === "/matches" && config.url === "/api/v1/requirements") ||
         (location.pathname === "/admin" && config.url === "/api/v1/admin/stats")))
      config.params = {...config.params, withCalendar:true};
  }
  return config;
});

type CalendarObserver = (clock: string, activity?: unknown, snapshot?: boolean) => void;
let calendarObserver: CalendarObserver | undefined;
let combineCalendar = false;
export let businessDay: string | undefined;
let marketStamp = -1;
export function acceptClock(clock:string) {
  const [time,date,zone,next]=clock.split('|');
  if (zone!=='Asia/Kolkata' || !Number.isFinite(Number(time)) || Number(time)<marketStamp || !(Number(next)>Number(time))) return false;
  businessDay=date;
  marketStamp=Number(time);
  return true;
}
export function watchCalendar(observer?: CalendarObserver) {
  calendarObserver = observer;
  if (!observer) { combineCalendar = false; businessDay = undefined; marketStamp = -1; }
}
export function combineCalendarReads(enabled: boolean) { combineCalendar = enabled; }

let profileRevision: string | undefined;
let profileChanged: (() => void) | undefined;

export function onProfileRevisionChanged(handler?: () => void) {
  profileChanged = handler;
}

apiClient.interceptors.response.use(
  (response) => {
    const attached = response.config.params?.withCalendar && response.data?.activity;
    if (attached) response.data = response.data.result;
    const clock = response.headers['x-market-clock'];
    if (clock && response.config.headers.Authorization === `Bearer ${getStoredToken()}` && !obsolete(response.config.signal as AbortSignal)) {
      if (calendarObserver) calendarObserver(clock, attached, response.config.url === '/api/v1/live/calendar');
      else acceptClock(clock);
    }
    const revision = response.headers['x-profile-revision'];
    if (revision && response.config.headers.Authorization === `Bearer ${getStoredToken()}`) {
      if (response.config.url === '/api/v1/users/me') profileRevision = revision;
      else if (profileRevision !== revision) profileChanged?.();
    }
    return response;
  },
  (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const requestUrl = error.config?.url ?? '';
      const isAuthEntry =
        requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');
      if (!isAuthEntry && getStoredToken() && error.config?.headers.Authorization === `Bearer ${getStoredToken()}`) {
        clearStoredToken();
        unauthorizedHandler?.();
      }
    }
    return Promise.reject(error);
  }
);

export function uncertainMutation(error: unknown): boolean {
  return axios.isAxiosError(error) && (!error.response || error.response.status >= 500 || error.response.status === 408);
}

export function extractErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as Partial<ErrorResponse> | undefined;
    if (data?.message) {
      return data.message;
    }
    if (error.code === 'ERR_NETWORK') {
      return 'We could not connect right now. Please check your connection and try again.';
    }
    if (error.code === 'ECONNABORTED') {
      return 'The request took too long to respond. Please try again.';
    }
    return 'Something went wrong while completing your request. Please try again.';
  }
  return error instanceof Error
    ? 'Something went wrong. Please try again.'
    : 'An unexpected error occurred. Please try again.';
}

export function extractFieldErrors(error: unknown): Record<string, string> {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as Partial<ErrorResponse> | undefined;
    if (data?.fieldErrors && typeof data.fieldErrors === 'object') {
      return data.fieldErrors;
    }
  }
  return {};
}
