export function mlIsNativeAndroid() {
  return Boolean(typeof window !== 'undefined' && window.MirrorLabAndroid);
}

export function mlIsTouchDevice() {
  if (mlIsNativeAndroid()) return true;
  if (typeof window === 'undefined') return false;
  const coarse = typeof window.matchMedia === 'function'
    ? window.matchMedia('(pointer: coarse)').matches
    : false;
  return Boolean(coarse || 'ontouchstart' in window);
}

export function mlHaptic(kind = 'light') {
  try {
    if (typeof window !== 'undefined' && window.MirrorLabAndroid && typeof window.MirrorLabAndroid.haptic === 'function') {
      window.MirrorLabAndroid.haptic(String(kind));
    }
  } catch {
    // Ignore haptic bridge errors safely
  }
}

export function mlShareOrDownload(title, text, filename, mimeType = 'text/plain') {
  try {
    if (typeof window !== 'undefined' && window.MirrorLabAndroid && typeof window.MirrorLabAndroid.shareText === 'function') {
      window.MirrorLabAndroid.shareText(String(title), String(text));
      return 'shared';
    }
  } catch {
    // Fall through to browser download
  }

  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return 'downloaded';
}
