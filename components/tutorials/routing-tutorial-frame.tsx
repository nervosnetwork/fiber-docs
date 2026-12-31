'use client';

import Image from 'next/image';
import Link from 'next/link';
import {
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import styles from './fiber-wasm-quickstart.module.css';
import { liveTutorials } from './tutorial-registry';
import { MobileTutorialPicker } from './mobile-tutorial-picker';

export type RoutingCodeFile = {
  starter?: { path: string; symbol: string };
  id: string;
  label: string;
  language: string;
  code: string;
};

export type RoutingCodeFocus = {
  file: string;
  start: number;
  end: number;
};

const tutorials = liveTutorials;

const syntaxPattern =
  /(\/\/.*$|\/\*.*?\*\/|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|<\/?[A-Za-z][\w.]*|\b(?:import|from|export|default|const|let|var|function|async|await|return|if|else|throw|new|typeof|instanceof|true|false|null|undefined|type|interface|extends|implements|as|in|of)\b|\b(?:[A-Z][A-Za-z0-9_]*|[a-zA-Z_$][\w$]*(?=\())\b|\b\d[\d_]*(?:\.\d+)?n?\b)/g;

function syntaxClass(token: string) {
  if (token.startsWith('//') || token.startsWith('/*')) return styles.tokenComment;
  if (/^['"`]/.test(token)) return styles.tokenString;
  if (token.startsWith('<')) return styles.tokenTag;
  if (/^\d/.test(token)) return styles.tokenNumber;
  if (/^[A-Z]/.test(token)) return styles.tokenType;
  if (/^(true|false|null|undefined)$/.test(token)) return styles.tokenConstant;
  if (
    /^(import|from|export|default|const|let|var|function|async|await|return|if|else|throw|new|typeof|instanceof|type|interface|extends|implements|as|in|of)$/.test(
      token,
    )
  ) {
    return styles.tokenKeyword;
  }
  return styles.tokenFunction;
}

function highlightLine(line: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let cursor = 0;

  for (const match of line.matchAll(syntaxPattern)) {
    const index = match.index ?? 0;
    if (index > cursor) parts.push(line.slice(cursor, index));
    parts.push(
      <span className={syntaxClass(match[0])} key={`${index}-${match[0]}`}>
        {match[0]}
      </span>,
    );
    cursor = index + match[0].length;
  }

  if (cursor < line.length) parts.push(line.slice(cursor));
  return parts;
}

export function RoutingCodeBlock({
  file,
  focus = null,
}: {
  file: RoutingCodeFile;
  focus?: RoutingCodeFocus | null;
}) {
  const codeRef = useRef<HTMLPreElement | null>(null);

  useEffect(() => {
    if (!focus || focus.file !== file.id) return;
    const code = codeRef.current;
    const line = code?.querySelector<HTMLElement>(`[data-line="${focus.start}"]`);
    if (!code || !line) return;
    const lineTop =
      line.getBoundingClientRect().top -
      code.getBoundingClientRect().top +
      code.scrollTop;
    code.scrollTo({
      top: Math.max(0, lineTop - code.clientHeight * 0.28),
      behavior: 'smooth',
    });
  }, [file.id, focus]);

  return (
    <pre className={styles.code} aria-label={`${file.label} code`} ref={codeRef}>
      <code>
        {file.code.split('\n').map((line, index) => {
          const lineNumber = index + 1;
          const isFocused =
            focus?.file === file.id &&
            lineNumber >= focus.start &&
            lineNumber <= focus.end;

          return (
            <span
              className={`${styles.codeLine} ${
                isFocused ? styles.focusedCodeLine : ''
              }`}
              data-line={lineNumber}
              key={`${file.id}-${index}`}
            >
              <span className={styles.lineNumber}>{lineNumber}</span>
              <span>{line ? highlightLine(line) : ' '}</span>
            </span>
          );
        })}
      </code>
    </pre>
  );
}

export function TutorialToolbar({
  currentTutorialIndex,
  downloadHref,
  articleProgress,
  onDemoAction,
  demoActionLabel,
  demoActionArrow = '↓',
  headerRef,
}: {
  currentTutorialIndex: number;
  downloadHref?: string;
  articleProgress: number;
  onDemoAction?: () => void;
  demoActionLabel?: string;
  demoActionArrow?: string;
  headerRef?: Ref<HTMLElement>;
}) {
  const tutorialMenuRef = useRef<HTMLDivElement>(null);
  const [tutorialMenuOpen, setTutorialMenuOpen] = useState(false);

  useEffect(() => {
    if (!tutorialMenuOpen) return;
    const closeOnPointerDown = (event: PointerEvent) => {
      if (
        tutorialMenuRef.current &&
        !tutorialMenuRef.current.contains(event.target as Node)
      ) {
        setTutorialMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setTutorialMenuOpen(false);
    };
    document.addEventListener('pointerdown', closeOnPointerDown);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnPointerDown);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [tutorialMenuOpen]);

  return (
    <header ref={headerRef} className={`${styles.tutorialToolbar} ${styles.routingToolbar}${onDemoAction ? '' : ` ${styles.toolbarWithoutDemo}`}`}>
      <MobileTutorialPicker currentTutorialIndex={currentTutorialIndex} />
      <div className={styles.tutorialSelect} ref={tutorialMenuRef}>
        <button
          aria-expanded={tutorialMenuOpen}
          aria-haspopup="menu"
          className={styles.tutorialSelectButton}
          onClick={() => setTutorialMenuOpen((open) => !open)}
          type="button"
        >
          <span>Tutorial: {tutorials[currentTutorialIndex].shortTitle}</span>
          <Image
            alt=""
            aria-hidden="true"
            className={styles.selectChevron}
            height={18}
            src="/icon-chevron-down.svg"
            width={18}
          />
        </button>
        {tutorialMenuOpen && (
          <div className={styles.tutorialMenu} role="menu">
            {tutorials.map((tutorial, index) => (
              <Link
                aria-current={
                  index === currentTutorialIndex ? 'page' : undefined
                }
                className={
                  index === currentTutorialIndex
                    ? styles.tutorialMenuCurrent
                    : undefined
                }
                href={tutorial.href}
                key={tutorial.href}
                onClick={() => setTutorialMenuOpen(false)}
                role="menuitem"
              >
                <span>{tutorial.shortTitle}</span>
                {index === currentTutorialIndex && (
                  <Image
                    alt=""
                    aria-hidden="true"
                    height={18}
                    src="/icon-checkmark.svg"
                    width={18}
                  />
                )}
              </Link>
            ))}
          </div>
        )}
      </div>
      {onDemoAction && (
        <button className={styles.runDemoAction} onClick={onDemoAction} type="button">
          {demoActionLabel} <span aria-hidden="true">{demoActionArrow}</span>
        </button>
      )}
      {downloadHref && <div className={styles.toolbarActions}>
        <a download href={downloadHref}>
          <Image
            alt=""
            aria-hidden="true"
            height={18}
            src="/icon-download.svg"
            width={18}
          />
          Download project
        </a>
      </div>}
      <div className={styles.horizontalProgress} aria-hidden="true">
        <span
          className={styles.progressFill}
          style={{ transform: `scaleX(${articleProgress})` }}
        />
      </div>
    </header>
  );
}

export function TutorialFooter({
  currentTutorialIndex,
  className,
}: {
  currentTutorialIndex: number;
  className?: string;
}) {
  const previousHref = tutorials[currentTutorialIndex - 1]?.href ?? '/docs/build/interactive-tutorials';
  const nextHref = tutorials[currentTutorialIndex + 1]?.href;

  return (
    <nav className={className ? `${styles.tutorialFooter} ${className}` : styles.tutorialFooter} aria-label="Tutorial navigation">
      <Link href={previousHref}>
        <span aria-hidden="true">←</span> Previous
      </Link>
      {nextHref ? (
        <Link href={nextHref}>
          Next <span aria-hidden="true">→</span>
        </Link>
      ) : (
        <button disabled type="button">Next <span aria-hidden="true">→</span></button>
      )}
    </nav>
  );
}

export function RoutingTutorialFrame({
  article,
  tutorialId,
  codeFiles,
  sectionCode,
  defaultFile,
  downloadHref,
  demoTitle,
  demoDescription,
  continuation,
  liveDemo,
  demoFirst = false,
  walkthroughDescription = 'See how the result rules, Hold Invoice, and payment decision map to the Fiber SDK calls used by the demo.',
}: {
  article: ReactNode;
  tutorialId: string;
  codeFiles: RoutingCodeFile[];
  sectionCode: Record<string, RoutingCodeFocus>;
  defaultFile: string;
  downloadHref: string;
  demoTitle: string;
  demoDescription: string;
  continuation?: ReactNode;
  liveDemo: ReactNode;
  demoFirst?: boolean;
  walkthroughDescription?: string;
}) {
  const currentTutorialIndex = tutorials.findIndex((tutorial) => tutorial.id === tutorialId);
  const topRef = useRef<HTMLDivElement | null>(null);
  const demoRef = useRef<HTMLElement | null>(null);
  const walkthroughRef = useRef<HTMLElement | null>(null);
  const articleRef = useRef<HTMLDivElement | null>(null);
  const [activeSection, setActiveSection] = useState('intro');
  const [articleProgress, setArticleProgress] = useState(0);
  const [articleAtBottom, setArticleAtBottom] = useState(false);
  const [liveDemoActive, setLiveDemoActive] = useState(false);
  const [activeFile, setActiveFile] = useState(defaultFile);
  const [codeFocus, setCodeFocus] = useState<RoutingCodeFocus | null>(null);
  const [copied, setCopied] = useState(false);

  const currentFile =
    codeFiles.find((file) => file.id === activeFile) ?? codeFiles[0];

  const syncToSection = useCallback(
    (section: string) => {
      setActiveSection(section);
      const nextCode = sectionCode[section];
      if (!nextCode) {
        setCodeFocus(null);
        return;
      }
      setActiveFile(nextCode.file);
      setCodeFocus(nextCode);
    },
    [sectionCode],
  );

  useEffect(() => {
    const articleElement = articleRef.current;
    if (!articleElement) return;

    const onScroll = () => {
      const sections = Array.from(
        articleElement.querySelectorAll<HTMLElement>('[data-tutorial-section]'),
      );
      const maxScroll = articleElement.scrollHeight - articleElement.clientHeight;
      if (demoFirst) {
        // Allow for the footer taking up space when it first appears.
        setArticleAtBottom(shown => maxScroll - articleElement.scrollTop <= (shown ? 72 : 2));
      }
      setArticleProgress(
        maxScroll <= 0
          ? 1
          : Math.min(1, Math.max(0, articleElement.scrollTop / maxScroll)),
      );
      const articleTop = articleElement.getBoundingClientRect().top;
      let next = sections[0]?.dataset.tutorialSection ?? 'intro';
      for (const section of sections) {
        if (section.getBoundingClientRect().top - articleTop <= 180) {
          next = section.dataset.tutorialSection ?? next;
        } else {
          break;
        }
      }
      syncToSection(next);
    };

    onScroll();
    articleElement.addEventListener('scroll', onScroll, { passive: true });
    return () => articleElement.removeEventListener('scroll', onScroll);
  }, [demoFirst, syncToSection]);

  useEffect(() => {
    articleRef.current
      ?.querySelectorAll<HTMLElement>('[data-tutorial-section]')
      .forEach((section) => {
        section.dataset.active = String(
          section.dataset.tutorialSection === activeSection,
        );
      });
  }, [activeSection]);

  useEffect(() => {
    const demo = demoRef.current;
    if (!demo) return;
    const observer = new IntersectionObserver(
      ([entry]) => setLiveDemoActive(entry.isIntersecting),
      { threshold: 0.2 },
    );
    observer.observe(demo);
    return () => observer.disconnect();
  }, []);

  const copyCode = useCallback(async () => {
    await navigator.clipboard.writeText(currentFile.code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1_500);
  }, [currentFile]);

  const toggleDemo = useCallback(() => {
    if (liveDemoActive) {
      if (demoFirst) {
        walkthroughRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else {
        topRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      }
      return;
    }
    demoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [demoFirst, liveDemoActive]);

  const articlePanel = (
    <div
      className={styles.article}
      onClick={(event) => {
        const section = (event.target as HTMLElement).closest<HTMLElement>(
          '[data-tutorial-section]',
        );
        if (section?.dataset.tutorialSection) {
          syncToSection(section.dataset.tutorialSection);
        }
      }}
      ref={articleRef}
    >
      {article}
    </div>
  );

  const codePanel = (
    <section className={styles.codePanel} aria-label="Tutorial project files">
      <div className={styles.fileTabs} role="tablist" aria-label="Code files">
        {codeFiles.map((file) => (
          <button
            aria-selected={file.id === activeFile}
            className={file.id === activeFile ? styles.activeTab : ''}
            key={file.id}
            onClick={() => {
              setActiveFile(file.id);
              setCodeFocus(null);
            }}
            role="tab"
            type="button"
          >
            {file.label}
          </button>
        ))}
      </div>
      <RoutingCodeBlock file={currentFile} focus={codeFocus} />
      <div className={styles.codeMeta}>
        <span>
          {currentFile.starter
            ? `Starter · ${currentFile.starter.path} · ${currentFile.starter.symbol}`
            : currentFile.label} <i>{currentFile.language}</i>
        </span>
        <button
          aria-label={
            copied ? `${currentFile.label} copied` : `Copy ${currentFile.label}`
          }
          className={styles.copyButton}
          onClick={copyCode}
          type="button"
        >
          <Image
            alt=""
            aria-hidden="true"
            height={18}
            src={copied ? '/icon-checkmark.svg' : '/icon-copy.svg'}
            width={18}
          />
          {copied ? 'Copied' : currentFile.starter ? 'Copy example' : 'Copy file'}
        </button>
      </div>
    </section>
  );

  const footer = <TutorialFooter currentTutorialIndex={currentTutorialIndex} className={demoFirst ? styles.walkthroughFooter : undefined} />;

  return (
    <div
      className={`${styles.shell} ${demoFirst ? '' : styles.paymentShell}`}
      ref={topRef}
    >
      <TutorialToolbar
        currentTutorialIndex={currentTutorialIndex}
        downloadHref={downloadHref}
        articleProgress={articleProgress}
        onDemoAction={toggleDemo}
        demoActionLabel={demoFirst
          ? liveDemoActive ? 'View code walkthrough' : 'Try live demo'
          : liveDemoActive ? 'Back to tutorial' : 'Run live demo'}
        demoActionArrow={liveDemoActive ? (demoFirst ? '↓' : '↑') : demoFirst ? '↑' : '↓'}
      />

      {demoFirst ? (
        <>
          <section className={styles.channelLiveDemo} ref={demoRef}>
            <div className={styles.liveDemoHeading}>
              <div>
                <span>Interactive tutorial · {tutorials[currentTutorialIndex].duration}</span>
                <h1>{demoTitle}</h1>
                <p>{demoDescription}</p>
                {continuation && <p className={styles.continuationNote}>{continuation}</p>}
              </div>
            </div>
            {liveDemo}
          </section>
          <div aria-hidden="true" className={styles.sectionDivider} />
          <header className={styles.walkthroughHeader} ref={walkthroughRef}>
            <span>Implementation walkthrough</span>
            <h2>Behind the scenes</h2>
            <p>
              {walkthroughDescription}
            </p>
          </header>
          <section className={styles.instructionWorkspace}>
            <div className={styles.instructionGrid}>
              {articlePanel}
              {codePanel}
            </div>
            {articleAtBottom && footer}
          </section>
        </>
      ) : (
        <>
          {articlePanel}
          <aside
            className={`${styles.workspace} ${styles.paymentWorkspace}`}
            aria-label="Live Fiber preview and tutorial project files"
          >
            <section className={styles.preview} ref={demoRef}>
              <div className={styles.liveDemoHeading}>
                <div>
                  <span>Fiber Testnet</span>
                  <h2>{demoTitle}</h2>
                  <p>{demoDescription}</p>
                </div>
              </div>
              {liveDemo}
            </section>
            {codePanel}
          </aside>
          {footer}
        </>
      )}
    </div>
  );
}
