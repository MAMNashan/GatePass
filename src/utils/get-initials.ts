/** Up to two uppercase initials from a display name, ignoring "(Sample)". */
export function getInitials(name: string): string {
  return name
    .replace('(Sample)', '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0]?.toUpperCase() ?? '')
    .join('');
}
