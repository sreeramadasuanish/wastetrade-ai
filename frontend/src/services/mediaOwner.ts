let owner: (()=>void) | undefined;

export function claimMedia(stop:()=>void) {
  if (owner !== stop) owner?.();
  owner=stop;
}
export function releaseMedia(stop:()=>void) {
  if (owner===stop) owner=undefined;
}
export function ownsMedia(stop:()=>void) {
  return owner===stop;
}
