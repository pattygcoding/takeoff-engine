import React from 'react';
import { Sun, Moon } from 'lucide-react';
import AnimatedThemeToggler from '@/core/components/shared/AnimatedThemeToggler';
import { useTheme } from '@/core/components/context/ThemeContext';
import { useTranslation } from '@/core/components/context/I18nContext';

export default function ThemeToggle({ className = '', variant = 'header' }: Readonly<{ className?: string; variant?: string }>) {
  const { isDark, toggleTheme } = useTheme();
  const { t } = useTranslation();

  const title = isDark
    ? t('core.theme.switchToLight', 'Switch to light mode')
    : t('core.theme.switchToDark', 'Switch to dark mode');

  if (variant === 'landing') {
    // Magic UI's animated toggler keeps the flat, ink-outlined landing chrome while adding the
    // circular theme reveal.
    return (
      <AnimatedThemeToggler
        title={title}
        label={title}
        className={`inline-flex h-9 w-9 cursor-pointer items-center justify-center border border-[var(--lp-ink)] bg-transparent text-[var(--lp-ink)] transition-colors hover:bg-[var(--lp-ink)] hover:text-[var(--lp-paper)] ${className}`}
      />
    );
  }

  if (variant === 'button') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        className={`flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-xl border transition cursor-pointer ${
          isDark
            ? 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-700'
            : 'bg-white hover:bg-slate-100 text-slate-700 border-slate-200'
        } ${className}`}
        title={title}
        aria-label={title}
      >
        <span>{isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}</span>
        <span>{isDark ? t('core.theme.light', 'Light') : t('core.theme.dark', 'Dark')}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={`relative p-2 rounded-xl border transition cursor-pointer flex items-center justify-center ${
        isDark
          ? 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-700 shadow-xs'
          : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200 shadow-xs'
      } ${className}`}
      title={title}
      aria-label={title}
    >
      <span className="select-none">{isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}</span>
    </button>
  );
}
