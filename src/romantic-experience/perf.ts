/** Device-aware settings. Weaker phones get fewer decorative particles, never "no animation". */
export type Tier = 'high' | 'mid' | 'low'

export interface PerfProfile {
  tier: Tier
  dpr: number
  ambientPetals: number
  ambientSparkles: number
  burstSparkles: number
  burstPetals: number
  maxFps: number
  reducedMotion: boolean
}

export function detectPerf(): PerfProfile {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } }
  const cores = nav.hardwareConcurrency || 4
  const mem = nav.deviceMemory || 4
  const saveData = !!nav.connection?.saveData
  let tier: Tier = 'high'
  if (mem <= 2 || cores <= 2) tier = 'low'
  else if (mem <= 4 || cores <= 4 || saveData) tier = 'mid'
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  const dprRaw = window.devicePixelRatio || 1
  const table: Record<Tier, Omit<PerfProfile, 'tier' | 'reducedMotion'>> = {
    high: { dpr: Math.min(dprRaw, 1.75), ambientPetals: 14, ambientSparkles: 20, burstSparkles: 72, burstPetals: 24, maxFps: 60 },
    mid: { dpr: Math.min(dprRaw, 1.4), ambientPetals: 10, ambientSparkles: 12, burstSparkles: 46, burstPetals: 16, maxFps: 60 },
    low: { dpr: 1, ambientPetals: 6, ambientSparkles: 7, burstSparkles: 28, burstPetals: 9, maxFps: 30 },
  }
  return { tier, reducedMotion, ...table[tier] }
}
