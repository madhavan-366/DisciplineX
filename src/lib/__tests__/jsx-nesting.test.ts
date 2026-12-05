import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { Checkbox } from '@/components/ui/checkbox';
import { OnboardingWalkthrough } from '@/components/help/onboarding-walkthrough';

const INTERACTIVE_CONTAINERS = new Set([
  'button',
  'Button',
  'Checkbox',
  'a',
  'Link',
  'label',
]);

const INTERACTIVE_CHILDREN = new Set([
  'button',
  'Button',
  'Checkbox',
  'a',
  'Link',
  'input',
  'select',
  'textarea',
  'label',
]);

function collectTsxFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsxFiles(fullPath));
    } else if (/\.(tsx|jsx)$/.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

function getTagName(node: ts.JsxTagNameExpression): string {
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isPropertyAccessExpression(node)) return node.getText();
  return '';
}

describe('HTML interactive element nesting & hydration safety', () => {
  it('has no nested buttons, checkboxes inside buttons, or interactive controls inside links/buttons across src/', () => {
    const srcRoot = path.resolve(process.cwd(), 'src');
    const files = collectTsxFiles(srcRoot);
    const violations: string[] = [];

    for (const file of files) {
      const source = fs.readFileSync(file, 'utf8');
      const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      const relPath = path.relative(process.cwd(), file);

      function visit(node: ts.Node, containerStack: Array<{ tag: string; line: number }>) {
        let nextStack = containerStack;

        if (ts.isJsxElement(node)) {
          const tag = getTagName(node.openingElement.tagName);
          const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
          if (INTERACTIVE_CHILDREN.has(tag) && containerStack.length > 0) {
            const parent = containerStack[containerStack.length - 1];
            violations.push(`${relPath}:${line} <${tag}> inside <${parent.tag}> (line ${parent.line})`);
          }
          if (INTERACTIVE_CONTAINERS.has(tag)) {
            nextStack = [...containerStack, { tag, line }];
          }
        } else if (ts.isJsxSelfClosingElement(node)) {
          const tag = getTagName(node.tagName);
          const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
          if (INTERACTIVE_CHILDREN.has(tag) && containerStack.length > 0) {
            const parent = containerStack[containerStack.length - 1];
            violations.push(`${relPath}:${line} <${tag} /> inside <${parent.tag}> (line ${parent.line})`);
          }
        }

        ts.forEachChild(node, (child) => visit(child, nextStack));
      }

      visit(sf, []);
    }

    expect(violations).toEqual([]);
  });

  it('keeps Checkbox rendering as an accessible native button[role=checkbox] without extra wrapper nesting', () => {
    const html = renderToStaticMarkup(
      React.createElement(Checkbox, {
        checked: true,
        'aria-label': 'Sample checkbox',
      })
    );

    expect(html).toContain('<button');
    expect(html).toContain('role="checkbox"');
    expect(html).toContain('aria-checked="true"');
    expect(html.match(/<button\b/g)?.length).toBe(1);
  });

  it('server-renders OnboardingWalkthrough closed initially without hydration markup issues', () => {
    const html = renderToStaticMarkup(
      React.createElement(OnboardingWalkthrough, { userId: 'user-1' })
    );
    expect(html).toBe('');
  });
});
