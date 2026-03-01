export function getThemeClass(baseClass: string, themeColor: string): string {
  // Replace rose with the current theme color
  return baseClass.replace(/rose/g, themeColor);
}

export function getThemedClasses(classes: string, themeColor: string): string {
  if (themeColor === 'rose') return classes;

  // Replace all rose occurrences with the current theme color
  return classes
    .split(' ')
    .map(cls => cls.replace(/rose/g, themeColor))
    .join(' ');
}
