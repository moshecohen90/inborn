/** RMS level of one PCM frame in dBFS (-∞ for digital silence, capped at -100). */
export function rmsDb(samples: ArrayLike<number>, fullScale = 32768): number {
  if (!samples.length) return -100;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i]! / fullScale;
    sum += v * v;
  }
  const rms = Math.sqrt(sum / samples.length);
  return rms > 0 ? Math.max(-100, 20 * Math.log10(rms)) : -100;
}
