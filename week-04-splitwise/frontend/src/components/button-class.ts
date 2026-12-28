const variants = {
  primary: 'bg-brand text-white hover:bg-brand-dark',
  secondary: 'border border-line bg-white hover:bg-canvas',
  danger: 'border border-danger/40 bg-white text-danger hover:bg-danger-soft',
};

export type ButtonVariant = keyof typeof variants;

// Shared by buttons and links that look like buttons.
export const buttonClass = (variant: ButtonVariant = 'primary') =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-4 font-medium transition-colors disabled:opacity-60 ${variants[variant]}`;
