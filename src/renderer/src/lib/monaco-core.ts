/*
 * Core Monaco editor for DinoDB.
 *
 * `import 'monaco-editor'` loads monaco-editor/esm/vs/index.js, which also
 * registers ~90 built-in languages and the TypeScript, CSS, HTML and JSON
 * language workers (~17 MB of build output). DinoDB only uses its own
 * `mongodb` language (see ./monaco.ts), so this module mirrors index.js
 * without the `languages/*` imports: the editor API plus every editor feature.
 *
 * Keep this list in sync with monaco-editor/esm/vs/index.js when upgrading
 * monaco-editor. Always import Monaco through this module, never through
 * 'monaco-editor' directly.
 */

// All editor contributions (find, suggest, folding, comment, multicursor, ...).
import 'monaco-editor/features/register.all.js';
// Modules index.js imports in addition to features/register.all.js.
import 'monaco-editor/editor/browser/coreCommands.js';
import 'monaco-editor/editor/common/standaloneStrings.js';
import 'monaco-editor/editor/contrib/caretOperations/browser/caretOperations.js';
import 'monaco-editor/editor/contrib/dropOrPasteInto/browser/copyPasteContribution.js';
import 'monaco-editor/editor/contrib/find/browser/findController.js';
import 'monaco-editor/editor/contrib/gotoError/browser/markerSelectionStatus.js';
import 'monaco-editor/editor/contrib/gotoSymbol/browser/goToCommands.js';
import 'monaco-editor/editor/contrib/semanticTokens/browser/documentSemanticTokens.js';
import 'monaco-editor/editor/contrib/suggest/browser/suggestController.js';
// The package "exports" map only resolves .js subpaths, so this stylesheet is
// imported by relative path.
import '../../../../node_modules/monaco-editor/esm/vs/base/browser/ui/codicons/codicon/codicon-modifiers.css';

export * from 'monaco-editor/editor/editor.api.js';
