import { useEffect } from 'react';
import { CheckCircle2, Database } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

function ScoreBox({ label, value, tone }) {
  const color = tone === 'cyan' ? 'text-cyan-200 border-cyan-400/30 bg-cyan-400/10' : 'text-zinc-200 border-zinc-800 bg-zinc-950';
  return (
    <div className={`min-w-24 rounded-lg border px-4 py-3 ${color}`}>
      <p className="text-xs text-zinc-500">{label}</p>
      <p className="mt-1 text-3xl font-semibold">{value}</p>
    </div>
  );
}

function ReportPanel({ title, items, tone }) {
  const accent = tone === 'emerald' ? 'bg-emerald-300' : 'bg-amber-300';
  return (
    <section className="rounded-lg border border-zinc-800 bg-zinc-950 p-5">
      <h2 className="text-lg font-semibold text-zinc-100">{title}</h2>
      <div className="mt-4 space-y-3">
        {items.length ? (
          items.map((item) => (
            <div key={item} className="flex gap-3 rounded-md border border-zinc-800 bg-zinc-900 px-4 py-3">
              <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${accent}`} />
              <p className="text-sm leading-6 text-zinc-300">{item}</p>
            </div>
          ))
        ) : (
          <p className="text-sm text-zinc-500">No items recorded.</p>
        )}
      </div>
    </section>
  );
}

export default function Complete({ summary }) {
  const navigate = useNavigate();
  const report = summary?.finalEvaluation;

  useEffect(() => {
    document.documentElement.classList.add('synthora-secure-sandbox');
    return () => document.documentElement.classList.remove('synthora-secure-sandbox');
  }, []);

  return (
    <main className="mx-auto min-h-[calc(100vh-4rem)] max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <section className="rounded-lg border border-zinc-800 bg-zinc-900/80 p-6">
        <div className="flex flex-col gap-5 border-b border-zinc-800 pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-md border border-emerald-400/25 bg-emerald-400/10 px-3 py-2 text-sm font-medium text-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
              Interview Complete
            </div>
            <h1 className="mt-4 text-3xl font-semibold text-zinc-50">Final Evaluation Report</h1>
            <p className="mt-2 text-ml text-zinc-400">{report?.domain || 'Full-Stack Developer'}</p>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <ScoreBox label="Overall" value={report?.overallScore ?? summary?.finalScore ?? 0} tone="cyan" />
            <ScoreBox label="Technical" value={summary?.averageScore || 0} tone="zinc" />
            <ScoreBox label="Visual" value={summary?.visualScore || 0} tone="zinc" />
          </div>
        </div>

        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          <ReportPanel title="Strengths" items={report?.strengths || []} tone="emerald" />
          <ReportPanel title="Weaknesses" items={report?.weaknesses || []} tone="amber" />
        </div>

        <div className="mt-5 rounded-lg border border-zinc-800 bg-zinc-950 p-5">
          <h2 className="text-lg font-semibold text-zinc-100">Corrections</h2>
          <div className="mt-4 space-y-4">
            {(report?.corrections?.length ? report.corrections : []).map((item, index) => (
              <article key={`${item.question}-${index}`} className="rounded-md border border-zinc-800 bg-zinc-900 p-4">
                <p className="text-sm font-semibold text-cyan-200">{item.question}</p>
                <p className="mt-3 text-xs uppercase tracking-[0.18em] text-zinc-500">Your answer</p>
                <p className="mt-1 text-sm leading-6 text-zinc-300">{item.userAnswer}</p>
                <p className="mt-3 text-xs uppercase tracking-[0.18em] text-zinc-500">Correct explanation</p>
                <p className="mt-1 text-sm leading-6 text-zinc-300">{item.correctAnswerExplanation}</p>
              </article>
            ))}
            {!report?.corrections?.length && (
              <p className="text-sm text-zinc-500">No major corrections were generated for this session.</p>
            )}
          </div>
        </div>

        <div className="mt-5 rounded-lg border border-zinc-800 bg-zinc-950 p-5">
          <h2 className="text-lg font-semibold text-zinc-100">Suggestions</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {(report?.suggestions || []).map((item) => (
              <div key={item} className="rounded-md border border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-zinc-300">
                {item}
              </div>
            ))}
          </div>
        </div>

        <p className="mt-5 text-sm text-zinc-500">
          {summary?.answered || 0} answers evaluated. Visual readiness: {summary?.visualLabel || 'Not measured'}.
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-2 rounded-md bg-cyan-300 px-4 py-2 text-sm font-semibold text-zinc-950 transition hover:bg-cyan-200"
          >
            <CheckCircle2 className="h-4 w-4" />
            Back to Dashboard
          </button>
          <a
            href="http://localhost:4000/api/results"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-md border border-zinc-700 px-4 py-2 text-sm font-semibold text-zinc-200 transition hover:border-cyan-300/60"
          >
            <Database className="h-4 w-4" />
            Open Local Results
          </a>
        </div>
      </section>
    </main>
  );
}

