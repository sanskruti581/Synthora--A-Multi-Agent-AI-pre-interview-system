import { useEffect } from 'react';
import { XCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export default function Disqualified({ reason }) {
  const navigate = useNavigate();

  useEffect(() => {
    // Keep the user on the disqualified page.
    document.documentElement.classList.add('synthora-secure-sandbox');
    return () => document.documentElement.classList.remove('synthora-secure-sandbox');
  }, []);

  return (
    <main className="mx-auto grid min-h-[calc(100vh-4rem)] max-w-3xl place-items-center px-4">
      <section className="w-full rounded-lg border border-red-400/30 bg-red-950/20 p-8 text-center">
        <XCircle className="mx-auto h-12 w-12 text-red-300" />
        <h1 className="mt-5 text-3xl font-semibold text-zinc-50">Session Disqualified</h1>
        <p className="mt-3 text-zinc-300">{reason || 'The proctoring threshold was exceeded.'}</p>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/')} 
            className="inline-flex items-center gap-2 rounded-md border border-zinc-700 bg-zinc-950 px-4 py-2 text-sm font-semibold text-zinc-200 transition hover:border-red-300/60"
          >
            Return to Landing
          </button>
        </div>
      </section>
    </main>
  );
}

