import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from '@/core/components/context/I18nContext';

/**
 * The workspace breadcrumb back to the projects list.
 *
 * Shared by Step 1 (upload) and the Steps 2–4 project shell so the two headers cannot drift apart.
 * Rendered as an icon-led ghost button rather than a bare text link: it reads as navigation, keeps
 * a comfortable hit area, and hovers/focuses like every other control in the app.
 */
export default function BackToProjectsLink({ username }: Readonly<{ username: string }>) {
  const { t } = useTranslation();

  return (
    <Link
      to={`/${username}`}
      className="group -ml-2 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
    >
      <ArrowLeft
        className="h-3.5 w-3.5 shrink-0 text-slate-400 transition-transform duration-200 group-hover:-translate-x-0.5 group-hover:text-slate-700 dark:text-slate-500 dark:group-hover:text-slate-200"
        aria-hidden="true"
      />
      {t('product.projectWorkspace.backToProjects')}
    </Link>
  );
}
