import { parentPort } from 'node:worker_threads';
import { LocalLinter, SuggestionKind } from 'harper.js';
import { binaryInlined } from 'harper.js/binaryInlined';

let linterPromise = null;
let jobChain = Promise.resolve();

async function getLinter() {
  if (!linterPromise) {
    linterPromise = (async () => {
      const linter = new LocalLinter({ binary: binaryInlined });
      await linter.setup();
      return linter;
    })();
  }
  return linterPromise;
}

function formatSuggestion(suggestion, problemText) {
  const kind = suggestion.kind();
  const rep = String(suggestion.get_replacement_text() || '');
  if (kind === SuggestionKind.Remove) {
    return '(Remove)';
  }
  if (kind === SuggestionKind.InsertAfter) {
    return (problemText + rep).trim();
  }
  return rep.trim();
}

async function runLint(text) {
  const linter = await getLinter();
  const lints = await linter.lint(String(text || ''), { language: 'plaintext' });
  const results = [];

  for (let i = 0; i < lints.length; i += 1) {
    const lint = lints[i];
    let spanObj = null;
    const suggObjs = [];
    try {
      spanObj = lint.span();
      const start = Number(spanObj.start);
      const end = Number(spanObj.end);
      const problemText = String(lint.get_problem_text() || '');
      const lintKind = String(lint.lint_kind() || 'Miscellaneous');
      const lintKindPretty = String(lint.lint_kind_pretty() || lintKind);
      const message = String(lint.message() || 'Check grammar or spelling.');

      const rawSuggs = lint.suggestions() || [];
      const suggestions = [];
      for (let j = 0; j < rawSuggs.length; j += 1) {
        const s = rawSuggs[j];
        suggObjs.push(s);
        const formatted = formatSuggestion(s, problemText);
        if (formatted && !suggestions.includes(formatted) && suggestions.length < 3) {
          suggestions.push(formatted);
        }
      }

      results.push({
        start,
        end,
        problemText,
        lintKind,
        lintKindPretty,
        message,
        suggestions,
      });
    } finally {
      for (const s of suggObjs) {
        try { s.free(); } catch {}
      }
      if (spanObj) {
        try { spanObj.free(); } catch {}
      }
      try { lint.free(); } catch {}
    }
  }

  return results;
}

if (parentPort) {
  // Warm up the singleton linter immediately in the background worker
  getLinter().catch(() => {});

  parentPort.on('message', (msg) => {
    if (!msg || typeof msg.id === 'undefined') return;
    if (msg.type === 'shutdown') {
      if (linterPromise) {
        linterPromise.then((l) => l.dispose()).catch(() => {}).finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
      return;
    }

    jobChain = jobChain
      .then(async () => {
        const lints = await runLint(msg.text || '');
        parentPort.postMessage({ id: msg.id, ok: true, lints });
      })
      .catch((err) => {
        parentPort.postMessage({
          id: msg.id,
          ok: false,
          error: (err && err.message) || 'Harper linter failed.',
        });
      });
  });
}
