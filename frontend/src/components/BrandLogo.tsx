import { Recycle } from 'lucide-react';

export interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = 'h-8 w-8' }: BrandLogoProps) {
  return (
    <Recycle aria-hidden strokeWidth={2.45} className={`shrink-0 text-blue-500 ${className}`}/>
  );
}
