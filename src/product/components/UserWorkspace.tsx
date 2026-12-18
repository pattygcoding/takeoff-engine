import { lazy, useState } from 'react';
import { PAGE_CONTAINER_CLASS } from '@/core/constants/layout.constants';
import { Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import Stepper from '@/product/components/Stepper';
import BackToProjectsLink from '@/product/components/BackToProjectsLink';
import NotFoundPage from '@/core/components/shared/NotFoundPage';
import UploadStep from '@/product/components/UploadStep';
import ProjectDashboard from '@/product/components/ProjectDashboard';
import { useAuth } from '@/core/components/context/AuthContext';
import { useTranslation } from '@/core/components/context/I18nContext';
import { DEFAULT_RATES } from '@/product/lib/calculations';
import { mergeAiRatesOverrides } from '@/product/lib/aiSettingsMerge';
import { useLocalStorageState } from '@/core/lib/shared/useLocalStorageState';
import { projectsApi } from '@/product/lib/projects';
import { isLocalDraftDirty, recordSavedFingerprint } from '@/product/lib/useProjectAutosave';
import type { ColumnDefinition, ImportContext, Project, Rates, TakeoffItem } from '@/types/models';

const ProjectWorkspace = lazy(() => import('@/product/components/ProjectWorkspace'));
const AccountSettings = lazy(() => import('@/core/components/auth/AccountSettings'));

/** The first candidate that is a non-empty array, or `[]`. */
function firstNonEmptyArray<T>(...candidates: unknown[]): T[] {
  for (const candidate of candidates) {
    if (Array.isArray(candidate) && candidate.length > 0) return candidate as T[];
  }
  return [];
}

/** The first candidate that is a non-empty object, or `null`. */
function firstNonEmptyObject<T>(...candidates: unknown[]): T | null {
  for (const candidate of candidates) {
    if (candidate && typeof candidate === 'object' && Object.keys(candidate).length > 0) return candidate as T;
  }
  return null;
}

export default function UserWorkspace() {
  const { username } = useParams();
  const { user } = useAuth();
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [items, setItems] = useLocalStorageState<TakeoffItem[]>('takeoff-engine.items', []);
  const [currentProject, setCurrentProject] = useLocalStorageState<Project | null>(
    'takeoff-engine.currentProject',
    null,
  );
  const [rates, setRates] = useLocalStorageState<Rates>('takeoff-engine.rates', DEFAULT_RATES);
  const [columns, setColumns] = useLocalStorageState<ColumnDefinition[]>('takeoff-engine.columns', []);
  const [importContext, setImportContext] = useState<ImportContext>({ file: null, mappingData: null });

  // Redirect if URL username doesn't match authenticated username
  if (user && username !== user.username) {
    return <Navigate to={`/${user.username}`} replace />;
  }

  const userStepPaths: Record<number, string> = {
    1: `/${username}/upload`,
    2: currentProject?.id ? `/${username}/takeoff/${currentProject.id}/edit` : `/${username}/edit`,
    3: currentProject?.id ? `/${username}/takeoff/${currentProject.id}/results` : `/${username}/results`,
  };

  const goToStep = (step: number) => navigate(userStepPaths[step]);

  const handleOpenProject = async (project: Project, targetStep: string = 'edit') => {
    let activeProject = project;
    try {
      // Fetch full project data with items_json and rates_json
      activeProject = (await projectsApi.getById(String(project.id))) || project;
    } catch (err) {
      console.error('Failed to load project details:', err);
      // Fall back to the project object the caller already had.
    }
    setCurrentProject(activeProject);

    // Never replace edits this browser has not pushed to the cloud yet.
    const keepLocalDraft = isLocalDraftDirty(activeProject.id, items, rates, columns);

    // Prefer the estimate payload, falling back to the project columns when it is empty.
    const est = activeProject.latestEstimate;
    const projectItems = firstNonEmptyArray<TakeoffItem>(est?.items_json, activeProject.items);
    if (!keepLocalDraft && projectItems.length > 0) setItems(projectItems);

    const projectRates = firstNonEmptyObject<Rates>(est?.rates_json, activeProject.rates);
    if (!keepLocalDraft && projectRates) setRates(projectRates);

    // The saved column schema restores any renamed/added/deleted passthrough columns.
    const projectColumns = est?.columns_json ?? activeProject.columns;
    if (!keepLocalDraft && Array.isArray(projectColumns)) setColumns(projectColumns);

    if (!keepLocalDraft) {
      recordSavedFingerprint(
        activeProject.id,
        projectItems.length > 0 ? projectItems : items,
        projectRates ?? rates,
        Array.isArray(projectColumns) ? projectColumns : columns,
      );
    }

    navigate(`/${username}/takeoff/${project.id}/${targetStep === 'results' ? 'results' : 'edit'}`);
  };

  const handleNewTakeoff = () => {
    setCurrentProject(null);
    setItems([]);
    setColumns([]);
    setImportContext({ file: null, mappingData: null });
    // Scope boundaries and the calculation plan belong to a project's import: a new takeoff must
    // not inherit the previous one's.
    setRates((previousRates) => ({ ...previousRates, scopeItems: [], calculation: undefined }));
    navigate(`/${username}/upload`);
  };

  const handleItemsParsed = (parsedItems: TakeoffItem[], options: ImportContext = {}) => {
    setItems(parsedItems);
    if (Array.isArray(options?.columns)) setColumns(options.columns);
    setImportContext({
      file: options?.file || null,
      mappingData: options?.mappingData || null,
      columns: options?.columns,
      quoteMeta: options?.quoteMeta,
      quoteSections: options?.quoteSections,
      scopeItems: options?.scopeItems,
      ratesOverrides: options?.ratesOverrides,
      projectMeta: options?.projectMeta,
      settingsApplied: options?.settingsApplied,
    });

    // Apply AI full-authority rate/markup/crew/equipment/misc/scope overrides (or deterministic
    // detected labor mode & sheet-derived scope items) onto the workspace rates.
    // Scope boundaries and the calculation plan are replaced, not merged: a fresh import supplies
    // them (every parser sends its own plan in `ratesOverrides`), and an import with none must not
    // inherit a previous takeoff's — a previous sheet's plan keys would zero every row of this one.
    setRates((prevRates) =>
      mergeAiRatesOverrides(
        { ...prevRates, scopeItems: [], calculation: undefined },
        {
          ratesOverrides: options?.ratesOverrides,
          detectedLaborMode: options?.detectedLaborMode,
          scopeItems: options?.scopeItems,
        },
      ),
    );

    navigate(`/${username}/edit`);
  };

  return (
    <Routes>
      {/* Default User Route: Projects Dashboard */}
      <Route
        path="/"
        element={
          <ProjectDashboard
            onOpenProject={handleOpenProject}
            onNewTakeoff={handleNewTakeoff}
          />
        }
      />
      <Route
        path="/projects"
        element={
          <ProjectDashboard
            onOpenProject={handleOpenProject}
            onNewTakeoff={handleNewTakeoff}
          />
        }
      />

      {/* Account Settings */}
      <Route
        path="/settings"
        element={<AccountSettings />}
      />

      {/* Step 1: Upload */}
      <Route
        path="/upload"
        element={
          <>
            <div className="bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-200/70 dark:border-slate-800/80">
              <div className={`${PAGE_CONTAINER_CLASS} py-2.5 flex flex-wrap items-center justify-between gap-3`}>
                <BackToProjectsLink username={username || ''} />
                {items.length > 0 && (
                  <button
                    type="button"
                    onClick={() => goToStep(2)}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 cursor-pointer"
                  >
                    {t('product.uploadStep.returnToActiveTakeoff', { count: items.length })}
                  </button>
                )}
              </div>
            </div>
            <Stepper step={1} onStepClick={goToStep} hasItems={items.length > 0} />
            <UploadStep onItemsParsed={handleItemsParsed} currentRates={rates} />
          </>
        }
      />

      {/* Existing Saved Takeoff Routes with Direct Project ID */}
      <Route
        path="/takeoff/:projectId/edit"
        element={
          <ProjectWorkspace
            step={2}
            items={items}
            setItems={setItems}
            rates={rates}
            setRates={setRates}
            currentProject={currentProject}
            setCurrentProject={setCurrentProject}
            importContext={importContext}
            setImportContext={setImportContext}
            columns={columns}
            setColumns={setColumns}
          />
        }
      />
      <Route
        path="/takeoff/:projectId/results"
        element={
          <ProjectWorkspace
            step={3}
            items={items}
            setItems={setItems}
            rates={rates}
            setRates={setRates}
            currentProject={currentProject}
            setCurrentProject={setCurrentProject}
            importContext={importContext}
            setImportContext={setImportContext}
            columns={columns}
            setColumns={setColumns}
          />
        }
      />
      <Route
        path="/takeoff/:projectId/export"
        element={
          <ProjectWorkspace
            step={4}
            items={items}
            setItems={setItems}
            rates={rates}
            setRates={setRates}
            currentProject={currentProject}
            setCurrentProject={setCurrentProject}
            importContext={importContext}
            setImportContext={setImportContext}
            columns={columns}
            setColumns={setColumns}
          />
        }
      />

      {/* Draft / Unsaved Takeoff Routes */}
      <Route
        path="/edit"
        element={
          <ProjectWorkspace
            step={2}
            items={items}
            setItems={setItems}
            rates={rates}
            setRates={setRates}
            currentProject={currentProject}
            setCurrentProject={setCurrentProject}
            importContext={importContext}
            setImportContext={setImportContext}
            columns={columns}
            setColumns={setColumns}
          />
        }
      />

      <Route
        path="/results"
        element={
          <ProjectWorkspace
            step={3}
            items={items}
            setItems={setItems}
            rates={rates}
            setRates={setRates}
            currentProject={currentProject}
            setCurrentProject={setCurrentProject}
            importContext={importContext}
            setImportContext={setImportContext}
            columns={columns}
            setColumns={setColumns}
          />
        }
      />

      <Route
        path="/export"
        element={
          <ProjectWorkspace
            step={4}
            items={items}
            setItems={setItems}
            rates={rates}
            setRates={setRates}
            currentProject={currentProject}
            setCurrentProject={setCurrentProject}
            importContext={importContext}
            setImportContext={setImportContext}
          />
        }
      />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
