import React from 'react';

type MagneticButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement>;

/** A restrained pointer-follow effect for primary actions. */
export const MagneticButton: React.FC<MagneticButtonProps> = ({
  onPointerMove,
  onPointerLeave,
  className = '',
  ...props
}) => (
  <button
    {...props}
    className={`magnetic-button ${className}`.trim()}
    onPointerMove={(event) => {
      onPointerMove?.(event);
      const bounds = event.currentTarget.getBoundingClientRect();
      const x = (event.clientX - bounds.left - bounds.width / 2) * 0.12;
      const y = (event.clientY - bounds.top - bounds.height / 2) * 0.12;
      event.currentTarget.style.setProperty('--magnetic-x', `${x.toFixed(1)}px`);
      event.currentTarget.style.setProperty('--magnetic-y', `${y.toFixed(1)}px`);
    }}
    onPointerLeave={(event) => {
      event.currentTarget.style.setProperty('--magnetic-x', '0px');
      event.currentTarget.style.setProperty('--magnetic-y', '0px');
      onPointerLeave?.(event);
    }}
  />
);
