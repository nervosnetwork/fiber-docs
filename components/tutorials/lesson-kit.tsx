'use client';

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import {
  RoutingCodeBlock,
  TutorialFooter,
  TutorialToolbar,
  type RoutingCodeFile,
} from './routing-tutorial-frame';
import { CopyIconButton } from './copy-icon-button';
import styles from './fiber-wasm-quickstart.module.css';
import lesson from './encrypted-data-lesson.module.css';

export type LessonStep = {
  id: string;
  label: string;
  complete: boolean;
  needsRestart?: boolean;
};

export * from './payment-kit';

export function LessonShell({
  tutorialIndex,
  eyebrow,
  title,
  lead,
  overview,
  steps,
  stepperClassName,
  children,
}: {
  tutorialIndex: number;
  eyebrow: string;
  title: string;
  lead: string;
  overview?: ReactNode;
  steps: LessonStep[];
  stepperClassName?: string;
  children: ReactNode;
}) {
  const shellRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLElement>(null);
  const stepperRef = useRef<HTMLElement>(null);
  const [readingStep, setReadingStep] = useState(steps[0]?.id ?? '');
  const [articleProgress, setArticleProgress] = useState(0);
  const stepIdsKey = steps.map((step) => step.id).join('|');

  useEffect(() => {
    const shell = shellRef.current;
    const toolbar = toolbarRef.current;
    const stepper = stepperRef.current;
    if (!shell || !toolbar || !stepper) return;
    const ids = stepIdsKey.split('|').filter(Boolean);
    let frame = 0;
    const update = () => {
      frame = 0;
      const readingLine = Math.max(toolbar.getBoundingClientRect().bottom, stepper.getBoundingClientRect().bottom) + 32;
      let active = ids[0] ?? '';
      for (const id of ids) {
        if ((document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= readingLine) {
          active = id;
        }
      }
      setReadingStep(active);
      const scrollDistance = shell.scrollHeight - shell.clientHeight;
      setArticleProgress(scrollDistance > 0 ? Math.min(1, Math.max(0, shell.scrollTop / scrollDistance)) : 0);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const resize = new ResizeObserver(() => {
      shell.style.setProperty('--lesson-header-height', `${toolbar.offsetHeight}px`);
      shell.style.setProperty('--lesson-stepper-height', `${stepper.offsetHeight}px`);
      schedule();
    });
    const article = shell.querySelector('main');
    if (article) resize.observe(article);
    resize.observe(toolbar);
    resize.observe(stepper);
    shell.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      resize.disconnect();
      shell.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
    };
  }, [stepIdsKey]);

  return (
    <div ref={shellRef} className={`${styles.shell} ${lesson.shell}`}>
      <TutorialToolbar
        currentTutorialIndex={tutorialIndex}
        articleProgress={articleProgress}
        headerRef={toolbarRef}
      />
      <main className={lesson.article}>
        <header className={lesson.intro}>
          <p className={lesson.eyebrow}>{eyebrow}</p>
          <h1>{title}</h1>
          <p className={lesson.lead}>{lead}</p>
          {overview && (
            <div className={lesson.subsection}>
              <h2>What you’ll do</h2>
              {overview}
            </div>
          )}
        </header>

        <nav
          ref={stepperRef}
          className={stepperClassName ? `${lesson.contents} ${stepperClassName}` : lesson.contents}
          aria-label="Lesson progress"
        >
          <ol>
            {steps.map((step, index) => (
              <li
                key={step.id}
                data-complete={step.complete}
                data-reading={step.id === readingStep}
                data-restart={step.needsRestart || undefined}
              >
                <a
                  href={`#${step.id}`}
                  aria-current={step.id === readingStep ? 'location' : undefined}
                  aria-label={`${index + 1}. ${step.label}, ${step.complete ? 'complete' : step.needsRestart ? 'restart browser nodes' : 'not complete'}`}
                >
                  <span className={lesson.stepNumber} aria-hidden="true">{step.complete ? '✓' : index + 1}</span>
                  <span>{step.label}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        {children}
      </main>
      <TutorialFooter currentTutorialIndex={tutorialIndex} />
    </div>
  );
}

export function LessonCode({
  codeFiles,
  files,
}: {
  codeFiles: RoutingCodeFile[];
  files: string[];
}) {
  const id = useId();
  const [active, setActive] = useState(0);
  const selectedFiles = files
    .map((fileId) => codeFiles.find((file) => file.id === fileId))
    .filter((file): file is RoutingCodeFile => Boolean(file));

  if (selectedFiles.length === 0) return null;

  return (
    <details className={lesson.code}>
      <summary>
        <strong>Explore the code</strong>
        <span className={lesson.disclosureIcon} aria-hidden="true" />
      </summary>
      {selectedFiles.length > 1 && (
        <div className={`${styles.fileTabs} ${lesson.codeTabs}`} role="tablist" aria-label="Code excerpts">
          {selectedFiles.map((file, index) => (
            <button
              key={file.id}
              type="button"
              role="tab"
              id={`${id}-tab-${index}`}
              aria-selected={active === index}
              aria-controls={`${id}-panel-${index}`}
              tabIndex={active === index ? 0 : -1}
              className={active === index ? styles.activeTab : undefined}
              onClick={() => setActive(index)}
              onKeyDown={(event) => {
                const offsets = { ArrowLeft: -1, ArrowRight: 1 };
                const offset = offsets[event.key as keyof typeof offsets];
                const next = event.key === 'Home' ? 0 : event.key === 'End' ? selectedFiles.length - 1
                  : offset ? (index + offset + selectedFiles.length) % selectedFiles.length : index;
                if (!offset && event.key !== 'Home' && event.key !== 'End') return;
                event.preventDefault();
                setActive(next);
                document.getElementById(`${id}-tab-${next}`)?.focus();
              }}
            >
              {file.label}
            </button>
          ))}
        </div>
      )}
      {selectedFiles.map((file, index) => (
        <div
          key={file.id}
          hidden={index !== active}
          {...(selectedFiles.length > 1 && {
            role: 'tabpanel',
            id: `${id}-panel-${index}`,
            'aria-labelledby': `${id}-tab-${index}`,
          })}
        >
          <div className={lesson.codeFileHeading}>
            <span>Tutorial example · {file.label}</span>
            <CopyIconButton value={file.code} label={`Copy excerpt from ${file.label}`} />
          </div>
          <RoutingCodeBlock file={file} />
          {file.starter && (
            <p className={lesson.prerequisiteHint}>
              In the starter project, see <code>{file.starter.symbol}</code> in <code>{file.starter.path}</code>.
            </p>
          )}
        </div>
      ))}
    </details>
  );
}
