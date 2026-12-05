'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Layers,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { HELP_SECTIONS, filterHelpSections } from '@/lib/help-content';
import { InteractiveDemoSandbox } from '@/components/help/interactive-sandbox';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export function HelpCenterView() {
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({
    'getting-started': true,
    'understanding-dashboard': true,
  });

  const filteredSections = useMemo(
    () => filterHelpSections(HELP_SECTIONS, searchQuery),
    [searchQuery]
  );

  const isSearching = searchQuery.trim().length > 0;

  function toggleSection(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  function jumpToSection(id: string) {
    setExpandedIds((prev) => ({ ...prev, [id]: true }));
    const el = document.getElementById(`help-section-${id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
            <BookOpen className="h-6 w-6 text-primary" />
            Help &amp; User Guide
          </h1>
          <p className="text-sm text-muted-foreground">
            Simple, step-by-step explanations for every feature in DisciplineX, plus an
            interactive demo sandbox.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          onClick={() =>
            window.dispatchEvent(new CustomEvent('disciplinex:restart-walkthrough'))
          }
        >
          <RotateCcw className="h-4 w-4" /> Restart Walkthrough
        </Button>
      </div>

      {/* Search & Quick Navigation */}
      <Card>
        <CardContent className="p-4 space-y-3">
          <div className="relative">
            <Search className="h-4 w-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search help topics (e.g. routine, sub-activity, missed, heatmap, dark mode)..."
              aria-label="Search help center"
              className="pl-9 pr-9"
            />
            {isSearching && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear help search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {HELP_SECTIONS.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => jumpToSection(sec.id)}
                className={cn(
                  'rounded-full border border-border bg-secondary/60 px-2.5 py-1 text-xs font-medium text-secondary-foreground hover:bg-accent transition-colors cursor-pointer',
                  isSearching &&
                    filteredSections.some((f) => f.id === sec.id) &&
                    'border-primary text-primary'
                )}
              >
                {sec.title}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Activity Hierarchy Visual Overview */}
      {!isSearching && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" />
              How DisciplineX Connects Together
            </CardTitle>
            <CardDescription>
              Your weekly template stays separate from generated daily activities so history is
              always protected
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl border border-border bg-secondary/40 p-3 space-y-1">
                <Badge variant="secondary">1. Monthly Routine</Badge>
                <p className="font-semibold pt-1">Date Range &amp; Skipped Dates</p>
                <p className="text-muted-foreground">
                  Choose a month or custom span and exclude holidays or rest days.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-secondary/40 p-3 space-y-1">
                <Badge variant="secondary">2. Weekly Routine</Badge>
                <p className="font-semibold pt-1">Monday → Sunday Tabs</p>
                <p className="text-muted-foreground">
                  Configure different Main Activities for each weekday independently.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-secondary/40 p-3 space-y-1">
                <Badge variant="secondary">3. Main Activity</Badge>
                <p className="font-semibold pt-1">One Card Per Session</p>
                <p className="text-muted-foreground">
                  Holds start/end time, duration, category, notes, and its own manual checkbox.
                </p>
              </div>
              <div className="rounded-xl border border-border bg-secondary/40 p-3 space-y-1">
                <Badge variant="secondary">4. Sub-Activities</Badge>
                <p className="font-semibold pt-1">Nested Steps &amp; Progress</p>
                <p className="text-muted-foreground">
                  Individual checkboxes &amp; step progress bar—never auto-completes the Main
                  Activity.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span>Quick links:</span>
              <Link href="/dashboard" className="text-primary hover:underline inline-flex items-center gap-1">
                Dashboard <ArrowRight className="h-3 w-3" />
              </Link>
              <Link href="/planner" className="text-primary hover:underline inline-flex items-center gap-1">
                Daily Planner <ArrowRight className="h-3 w-3" />
              </Link>
              <Link href="/routines" className="text-primary hover:underline inline-flex items-center gap-1">
                Weekly &amp; Monthly Routine <ArrowRight className="h-3 w-3" />
              </Link>
              <Link href="/calendar" className="text-primary hover:underline inline-flex items-center gap-1">
                Calendar <ArrowRight className="h-3 w-3" />
              </Link>
              <Link href="/analytics" className="text-primary hover:underline inline-flex items-center gap-1">
                Analytics <ArrowRight className="h-3 w-3" />
              </Link>
              <Link href="/habits" className="text-primary hover:underline inline-flex items-center gap-1">
                Habits <ArrowRight className="h-3 w-3" />
              </Link>
              <Link href="/report" className="text-primary hover:underline inline-flex items-center gap-1">
                Daily Report <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Interactive Demo Sandbox */}
      {!isSearching && <InteractiveDemoSandbox />}

      {/* Help Sections */}
      <div className="space-y-3">
        {isSearching && (
          <p className="text-xs text-muted-foreground">
            Showing {filteredSections.length} of {HELP_SECTIONS.length} sections matching &ldquo;
            {searchQuery.trim()}&rdquo;
          </p>
        )}

        {filteredSections.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center space-y-2">
              <p className="text-sm font-medium">No guide sections matched &ldquo;{searchQuery}&rdquo;</p>
              <p className="text-xs text-muted-foreground">
                Try searching for terms like &ldquo;routine&rdquo;, &ldquo;sub-activity&rdquo;,
                &ldquo;missed&rdquo;, &ldquo;heatmap&rdquo;, or &ldquo;dark mode&rdquo;.
              </p>
              <Button type="button" size="sm" variant="outline" onClick={() => setSearchQuery('')}>
                Show All Sections
              </Button>
            </CardContent>
          </Card>
        ) : (
          filteredSections.map((section) => {
            const isExpanded = isSearching || Boolean(expandedIds[section.id]);

            return (
              <Card key={section.id} id={`help-section-${section.id}`}>
                <button
                  type="button"
                  onClick={() => toggleSection(section.id)}
                  aria-expanded={isExpanded}
                  className="w-full text-left p-5 flex items-start justify-between gap-3 hover:bg-accent/30 transition-colors rounded-xl cursor-pointer"
                >
                  <div className="space-y-1">
                    <h2 className="text-base font-semibold tracking-tight">{section.title}</h2>
                    <p className="text-xs sm:text-sm text-muted-foreground">{section.summary}</p>
                  </div>
                  <span className="mt-0.5 text-muted-foreground shrink-0">
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </span>
                </button>

                {isExpanded && (
                  <CardContent className="pt-0 pb-5 space-y-4 border-t border-border mt-1">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-4 text-xs sm:text-sm">
                      <div className="rounded-lg border border-border bg-secondary/35 p-3 space-y-1">
                        <p className="font-semibold text-primary text-xs uppercase tracking-wider">
                          1. What It Is &amp; Why It Matters
                        </p>
                        <p className="text-foreground/90 leading-relaxed">{section.whatItIs}</p>
                        <p className="text-muted-foreground leading-relaxed">{section.whyUseful}</p>
                      </div>

                      <div className="rounded-lg border border-border bg-secondary/35 p-3 space-y-1">
                        <p className="font-semibold text-primary text-xs uppercase tracking-wider">
                          2. Problem Solved &amp; When to Use
                        </p>
                        <p className="text-foreground/90 leading-relaxed">{section.problemSolved}</p>
                        <p className="text-muted-foreground leading-relaxed">{section.whenToUse}</p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-primary">
                        3. Step-by-Step Instructions
                      </p>
                      <ol className="space-y-1.5 text-xs sm:text-sm">
                        {section.steps.map((step, idx) => (
                          <li key={idx} className="flex items-start gap-2.5">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary font-mono text-[11px] font-semibold">
                              {idx + 1}
                            </span>
                            <span className="leading-relaxed text-foreground/90">{step}</span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs sm:text-sm">
                      <div className="rounded-lg border border-border p-3 space-y-1.5">
                        <p className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">
                          What You Enter
                        </p>
                        <ul className="list-disc list-inside space-y-1 text-foreground/90">
                          {section.whatToEnter.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>

                      <div className="rounded-lg border border-border p-3 space-y-1.5">
                        <p className="font-semibold text-xs uppercase tracking-wider text-muted-foreground">
                          After Saving &amp; Feature Connections
                        </p>
                        <p className="text-foreground/90 leading-relaxed">{section.afterSaving}</p>
                        <ul className="list-disc list-inside space-y-1 text-muted-foreground pt-1">
                          {section.connections.map((conn, idx) => (
                            <li key={idx}>{conn}</li>
                          ))}
                        </ul>
                      </div>
                    </div>

                    <div className="rounded-lg border border-primary/25 bg-primary/5 p-3 text-xs sm:text-sm space-y-1">
                      <p className="font-semibold text-primary text-xs uppercase tracking-wider">
                        Realistic Example
                      </p>
                      <p className="text-foreground/90 leading-relaxed">{section.example}</p>
                    </div>

                    {section.extraNotes?.map((note, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-border bg-secondary/40 p-3 text-xs sm:text-sm space-y-1"
                      >
                        <p className="font-semibold text-foreground">{note.label}</p>
                        <p className="text-muted-foreground leading-relaxed">{note.body}</p>
                      </div>
                    ))}
                  </CardContent>
                )}
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
}
