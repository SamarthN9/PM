import React from 'react';

export function AlertBanner({
  variant = 'info',
  role,
  children
}: {
  variant?: 'info' | 'success' | 'warning' | 'error';
  role?: 'alert' | 'status';
  children: React.ReactNode;
}) {
  const computedRole = role ?? (variant === 'error' ? 'alert' : 'status');
  return (
    <div className={`alert alert-${variant}`} role={computedRole}>
      {children}
    </div>
  );
}
