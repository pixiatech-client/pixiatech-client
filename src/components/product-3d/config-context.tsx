'use client';

import { createContext, useContext, type ReactNode } from 'react';

import type { Product3DParamValues } from '@/lib/products/types';
import { PRODUCT_3D_MODELS, getProduct3DDefinition } from './catalog';

/**
 * Configuration CMS d'UN modèle, pour LE produit en cours.
 *
 * Ce contexte est fourni par `Product3DModule` (prévisualisation d'admin ET
 * fiche publique). Il ne contient jamais d'état global de sélection : chaque
 * produit porte sa propre configuration dans son document Firestore.
 */
export interface Product3DModelConfig {
  params?: Product3DParamValues;
}

export interface Product3DConfigValue {
  disabledModels?: string[];
  hiddenModels?: string[];
  modelParams?: Record<string, Product3DParamValues>;
}

const EMPTY_CONFIG: Product3DConfigValue = Object.freeze({});
const ConfigContext = createContext<Product3DConfigValue>(EMPTY_CONFIG);

/**
 * Sélection exclusive d'UN modèle par produit.
 *
 * `disabledModels` reste le champ persisté : il contient exactement les quatre
 * modèles non sélectionnés. Les autres réglages de la configuration sont
 * préservés, et chaque produit garde sa propre sélection dans Firestore.
 */
export function withExclusiveModel(
  config: Product3DConfigValue | null | undefined,
  selectedModelId: string
): Product3DConfigValue {
  const selected = getProduct3DDefinition(selectedModelId).id;
  const disabledModels = PRODUCT_3D_MODELS
    .filter((model) => model.id !== selected)
    .map((model) => model.id);
  return { ...(config ?? {}), disabledModels };
}

export function Product3DConfigProvider({
  value,
  children,
}: {
  value?: Product3DConfigValue | null;
  children: ReactNode;
}) {
  return <ConfigContext.Provider value={value ?? EMPTY_CONFIG}>{children}</ConfigContext.Provider>;
}

export function useProduct3DConfig(): Product3DConfigValue {
  return useContext(ConfigContext);
}

/** Configuration du modèle courant, isolée par identifiant technique stable. */
export function useProduct3DModelConfig(modelId: string): Product3DModelConfig {
  const config = useProduct3DConfig();
  const params = config.modelParams?.[modelId];
  if (!params) return EMPTY_MODEL_CONFIG;
  return { params };
}

const EMPTY_MODEL_CONFIG: Product3DModelConfig = Object.freeze({});

/**
 * Lit un paramètre éditable en conservant la valeur par défaut du module si le
 * CMS ne renseigne rien (ou si la valeur est corrompue).
 */
export function readProduct3DParam<const T extends string>(
  params: Product3DParamValues | undefined,
  key: string,
  fallback: T,
  allowed?: readonly T[]
): T {
  const raw = params?.[key];
  if (typeof raw !== 'string') return fallback;
  return !allowed || allowed.includes(raw as T) ? (raw as T) : fallback;
}

export function readProduct3DNumber(
  params: Product3DParamValues | undefined,
  key: string,
  fallback: number,
  min: number,
  max: number
): number {
  const raw = params?.[key];
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, raw));
}

export function readProduct3DBoolean(
  params: Product3DParamValues | undefined,
  key: string,
  fallback: boolean
): boolean {
  const raw = params?.[key];
  return typeof raw === 'boolean' ? raw : fallback;
}

export type Product3DBackgroundPhase = 'phase1' | 'phase2' | 'phase3';

export const PRODUCT_3D_BACKGROUND_PHASES: ReadonlyArray<{
  id: Product3DBackgroundPhase;
  number: 1 | 2 | 3;
  label: string;
  colorHex: string;
}> = [
  { id: 'phase1', number: 1, label: 'Nuit ambrée', colorHex: '#FF9900' },
  { id: 'phase2', number: 2, label: 'Glace prisme', colorHex: '#22D3EE' },
  { id: 'phase3', number: 3, label: 'Émeraude boréale', colorHex: '#10B981' },
];

/** Lit la phase d'arrière-plan par défaut configurée pour un modèle donné. */
export function getModelBackgroundPhase(
  config: Product3DConfigValue | null | undefined,
  modelId: string
): Product3DBackgroundPhase {
  const params = config?.modelParams?.[modelId];
  if (modelId === 'model7-seglightbox') {
    return readProduct3DParam(params, 'ambianceId', 'phase1', ['phase1', 'phase2', 'phase3']);
  }
  if (modelId === 'model8-holocabinet') {
    const theme = readProduct3DParam(params, 'backgroundTheme', 'amber-night', [
      'amber-night',
      'ice-prism',
      'boreal-emerald',
    ]);
    if (theme === 'ice-prism') return 'phase2';
    if (theme === 'boreal-emerald') return 'phase3';
    return 'phase1';
  }
  return readProduct3DParam(params, 'backgroundPhase', 'phase1', ['phase1', 'phase2', 'phase3']);
}

/** Retourne une nouvelle config avec la couleur d'arrière-plan par défaut mise à jour pour un modèle. */
export function withModelBackgroundPhase(
  config: Product3DConfigValue | null | undefined,
  modelId: string,
  phase: Product3DBackgroundPhase
): Product3DConfigValue {
  const prev = config ?? {};
  const prevParams = prev.modelParams ?? {};
  const currentModelParams = prevParams[modelId] ?? {};
  let patch: Product3DParamValues;
  if (modelId === 'model7-seglightbox') {
    patch = { ...currentModelParams, ambianceId: phase };
  } else if (modelId === 'model8-holocabinet') {
    const theme =
      phase === 'phase2' ? 'ice-prism' : phase === 'phase3' ? 'boreal-emerald' : 'amber-night';
    patch = { ...currentModelParams, backgroundTheme: theme };
  } else {
    patch = { ...currentModelParams, backgroundPhase: phase };
  }
  return {
    ...prev,
    modelParams: {
      ...prevParams,
      [modelId]: patch,
    },
  };
}
