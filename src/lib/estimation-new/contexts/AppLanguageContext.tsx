'use client';

import {createContext, useContext, type ReactNode} from 'react';
import {
  getAppDict,
  translateAppLabel,
  translateRoleLabel,
  translateTabLabel,
  type AppDictionary,
  type AppLang,
} from '@/lib/estimation-new/shared/appI18n';

interface AppLanguageContextValue {
  lang: AppLang;
  setLang: (next: AppLang) => void;
  t: AppDictionary;
  tl: (frenchText: string) => string;
  tr: (role: string) => string;
  tt: (tabId: string, frenchFallback: string) => string;
}

const defaultValue: AppLanguageContextValue = {
  lang: 'fr',
  setLang: () => {},
  t: getAppDict('fr'),
  tl: (s) => s,
  tr: (r) => translateRoleLabel(r, 'fr'),
  tt: (_id, f) => f,
};

const AppLanguageContext = createContext<AppLanguageContextValue>(defaultValue);

export function AppLanguageProvider({
  lang,
  setLang,
  children,
}: {
  lang: AppLang;
  setLang: (next: AppLang) => void;
  children: ReactNode;
}) {
  const value: AppLanguageContextValue = {
    lang,
    setLang,
    t: getAppDict(lang),
    tl: (frenchText: string) => translateAppLabel(frenchText, lang),
    tr: (role: string) => translateRoleLabel(role, lang),
    tt: (tabId: string, frenchFallback: string) => translateTabLabel(tabId, frenchFallback, lang),
  };
  return <AppLanguageContext.Provider value={value}>{children}</AppLanguageContext.Provider>;
}

export function useAppLang(): AppLanguageContextValue {
  return useContext(AppLanguageContext);
}
