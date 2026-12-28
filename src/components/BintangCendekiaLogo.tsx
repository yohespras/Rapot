import React, { useSyncExternalStore } from 'react';
import {
  DEFAULT_LOGO_DATA_URI,
  getActiveBrandLogoUrl,
  sanitizeLogoUrl,
  subscribeBrandLogo,
} from '../lib/brandLogo';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  logoUrl?: string;
}

export const BintangCendekiaLogo: React.FC<LogoProps> = ({
  size = 'md',
  className = '',
  logoUrl,
}) => {
  const globalLogoUrl = useSyncExternalStore(
    subscribeBrandLogo,
    getActiveBrandLogoUrl,
    getActiveBrandLogoUrl
  );
  const resolvedLogoUrl =
    sanitizeLogoUrl(logoUrl) || globalLogoUrl || DEFAULT_LOGO_DATA_URI;

  const dimensions =
    size === 'sm' ? 'w-10 h-10' : size === 'lg' ? 'w-24 h-24' : 'w-14 h-14';

  if (resolvedLogoUrl) {
    return (
      <img
        src={resolvedLogoUrl}
        alt="Logo Resmi Lembaga Bimbingan Belajar Bintang Cendekia"
        className={`${dimensions} shrink-0 object-contain rounded-lg ${className}`}
      />
    );
  }

  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`${dimensions} shrink-0 ${className}`}
      role="img"
      aria-label="Logo Resmi Lembaga Bimbingan Belajar Bintang Cendekia"
    >
      {/* Golden Laurel Wreath Left & Right */}
      <path
        d="M34 92C20 82 14 66 16 48C17 38 21 30 26 24"
        stroke="#D97706"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M86 92C100 82 106 66 104 48C103 38 99 30 94 24"
        stroke="#D97706"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      {/* Laurel Leaves Left */}
      <ellipse cx="20" cy="40" rx="5.5" ry="3" transform="rotate(-35 20 40)" fill="#F59E0B" />
      <ellipse cx="16" cy="53" rx="5.5" ry="3" transform="rotate(-15 16 53)" fill="#F59E0B" />
      <ellipse cx="18" cy="67" rx="5.5" ry="3" transform="rotate(10 18 67)" fill="#F59E0B" />
      <ellipse cx="25" cy="80" rx="5.5" ry="3" transform="rotate(30 25 80)" fill="#F59E0B" />
      {/* Laurel Leaves Right */}
      <ellipse cx="100" cy="40" rx="5.5" ry="3" transform="rotate(35 100 40)" fill="#F59E0B" />
      <ellipse cx="104" cy="53" rx="5.5" ry="3" transform="rotate(15 104 53)" fill="#F59E0B" />
      <ellipse cx="102" cy="67" rx="5.5" ry="3" transform="rotate(-10 102 67)" fill="#F59E0B" />
      <ellipse cx="95" cy="80" rx="5.5" ry="3" transform="rotate(-30 95 80)" fill="#F59E0B" />

      {/* Inner Shield Frame */}
      <rect
        x="34"
        y="24"
        width="52"
        height="54"
        rx="10"
        fill="#0F4C81"
        stroke="#38BDF8"
        strokeWidth="2.5"
      />
      <rect
        x="40"
        y="30"
        width="40"
        height="42"
        rx="6"
        fill="#0EA5E9"
        fillOpacity="0.22"
        stroke="#BAE6FD"
        strokeWidth="1.5"
      />

      {/* Open Book Symbol */}
      <path
        d="M44 58C44 55 50 54 60 57C70 54 76 55 76 58V67C76 64 70 63 60 66C50 63 44 64 44 67V58Z"
        fill="#FFFFFF"
      />
      <path d="M60 57V66" stroke="#0F4C81" strokeWidth="1.5" />

      {/* Academic Star */}
      <path
        d="M60 34L62.6 41.2L70.2 41.5L64.2 46.2L66.3 53.5L60 49.3L53.7 53.5L55.8 46.2L49.8 41.5L57.4 41.2L60 34Z"
        fill="#FBBF24"
        stroke="#FFFBEB"
        strokeWidth="1"
      />

      {/* Official Ribbon Banner */}
      <path
        d="M22 90C36 84 84 84 98 90L94 103C81 98 39 98 26 103L22 90Z"
        fill="#0F4C81"
        stroke="#F59E0B"
        strokeWidth="1.5"
      />
      <text
        x="60"
        y="97"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="7.4"
        fontWeight="700"
        fontFamily="Plus Jakarta Sans, sans-serif"
        letterSpacing="0.4"
      >
        BINTANG CENDEKIA
      </text>
    </svg>
  );
};
