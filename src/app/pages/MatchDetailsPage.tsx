import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Loader2, Lock, TrendingUp, ChevronLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { fetchSupabaseApi } from '../services/supabaseApi';

interface MatchStat {
  label: string;
  home: string | number;
  away: string | number;
}

interface FormGame {
  result: 'W' | 'D' | 'L';
}

interface H2HMatch {
  date: string;
  competition?: string;
  score?: string;
  result?: string;
}

interface MatchDetailsData {
  statistics?: MatchStat[];
  head_to_head?: H2HMatch[];
  home_form?: FormGame[];
  away_form?: FormGame[];
  full_analysis?: string;
  key_factors?: string[];
  venue?: string;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <h2 className="mb-3 font-heading text-sm font-bold uppercase tracking-wide text-muted-foreground">{title}</h2>
      {children}
    </div>
  );
}

function StatRow({ label, home, away }: MatchStat) {
  const hv = home != null && home !== '' ? String(home) : '—';
  const av = away != null && away !== '' ? String(away) : '—';
  const hn = parseFloat(String(home));
  const an = parseFloat(String(away));
  const bothNumeric = !isNaN(hn) && !isNaN(an);
  const homeHigher = bothNumeric && hn > an;
  const awayHigher = bothNumeric && an > hn;
  return (
    <div className="grid grid-cols-3 items-center border-b border-border py-2 last:border-0">
      <div className={`text-left text-sm font-semibold ${homeHigher ? 'text-accent' : 'text-foreground'}`}>{hv}</div>
      <div className="text-center text-xs text-muted-foreground">{label}</div>
      <div className={`text-right text-sm font-semibold ${awayHigher ? 'text-accent' : 'text-foreground'}`}>{av}</div>
    </div>
  );
}

function FormColumn({ team, form }: { team: string; form: FormGame[] }) {
  const color = (r: string) =>
    r === 'W'
      ? 'bg-accent-success text-background'
      : r === 'L'
        ? 'bg-destructive text-destructive-foreground'
        : 'bg-muted text-muted-foreground';
  return (
    <div>
      <p className="mb-2 truncate text-xs font-semibold text-foreground">{team}</p>
      <div className="flex flex-wrap gap-1">
        {form.map((f, i) => (
          <span key={i} className={`flex h-6 w-6 items-center justify-center rounded text-xs font-bold ${color(f.result)}`}>
            {f.result}
          </span>
        ))}
      </div>
    </div>
  );
}

export default function MatchDetailsPage() {
  const [searchParams] = useSearchParams();
  const { user } = useAuth();

  const home_team = searchParams.get('home_team') || '';
  const away_team = searchParams.get('away_team') || '';
  const league = searchParams.get('league') || '';
  const sport = searchParams.get('sport') || '';
  const tip = searchParams.get('tip') || '';
  const confidence = searchParams.get('confidence') || '';
  const kickoff = searchParams.get('kickoff') || '';
  const match_date = searchParams.get('match_date') || '';
  const isPremiumMatch = searchParams.get('is_premium') === 'true';

  const [data, setData] = useState<MatchDetailsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetchSupabaseApi<MatchDetailsData>('matchDetails', {
          home_team,
          away_team,
          league,
          sport,
        });
        if (alive) setData(res);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : 'Failed to load match details');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [home_team, away_team, league, sport]);

  const premium = user?.plan === 'premium';
  const locked = isPremiumMatch && !premium;

  const stats = data?.statistics ?? [];
  const h2h = data?.head_to_head ?? [];
  const homeForm = data?.home_form ?? [];
  const awayForm = data?.away_form ?? [];
  const analysis = data?.full_analysis ?? '';
  const keyFactors = data?.key_factors ?? [];
  const venue = data?.venue ?? '';

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8 sm:px-6">
      <Link
        to="/predictions"
        className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ChevronLeft className="h-4 w-4" />
        Back to predictions
      </Link>

      <div className="rounded-2xl border border-border bg-card p-6">
        <p className="text-xs text-muted-foreground">
          {[sport, league, venue, kickoff, match_date].filter(Boolean).join(' · ')}
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold text-foreground">
          {home_team} <span className="text-lg font-normal text-muted-foreground">vs</span> {away_team}
        </h1>
        {tip && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-md bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent">
              <TrendingUp className="h-3.5 w-3.5" />
              {tip}
            </span>
            {confidence && <span className="text-xs text-muted-foreground">{confidence}% confidence</span>}
            {isPremiumMatch && (
              <span className="rounded-full bg-premium px-2 py-0.5 text-[10px] font-bold uppercase text-background">
                PRO
              </span>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-8 w-8 animate-spin text-accent" />
        </div>
      ) : error ? (
        <div className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div>
      ) : (
        <div className="space-y-6">
          {stats.length > 0 && (
            <Section title="Match Statistics">
              {stats.map((s, i) => (
                <StatRow key={i} label={s.label} home={s.home} away={s.away} />
              ))}
            </Section>
          )}

          {(homeForm.length > 0 || awayForm.length > 0) && (
            <Section title="Recent Form">
              <div className="grid grid-cols-2 gap-4">
                <FormColumn team={home_team} form={homeForm} />
                <FormColumn team={away_team} form={awayForm} />
              </div>
            </Section>
          )}

          {h2h.length > 0 && (
            <Section title="Head-to-Head">
              <div className="space-y-2">
                {h2h.map((m, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm"
                  >
                    <span className="text-xs text-muted-foreground">
                      {m.date}
                      {m.competition ? ` · ${m.competition}` : ''}
                    </span>
                    <span className="font-medium text-foreground">{m.score || m.result}</span>
                  </div>
                ))}
              </div>
            </Section>
          )}

          <Section title="Full AI Analysis">
            {locked ? (
              <div className="relative min-h-32 rounded-lg border border-border bg-surface p-4">
                <p className="select-none text-sm text-muted-foreground blur-sm">
                  {analysis ||
                    'Detailed in-depth analysis of this fixture, covering tactics, form, injuries and the likely outcome.'}
                </p>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <Lock className="mb-2 h-6 w-6 text-premium" />
                  <p className="text-sm font-semibold text-foreground">Premium Analysis</p>
                  <Link
                    to="/premium"
                    className="mt-2 rounded-md bg-premium px-3 py-1.5 text-xs font-semibold text-background"
                  >
                    Unlock with Premium
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <p className="text-sm leading-relaxed text-muted-foreground">{analysis}</p>
                {keyFactors.length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {keyFactors.map((f, i) => (
                      <li key={i} className="flex gap-2 text-sm">
                        <span className="text-accent">•</span>
                        <span className="text-muted-foreground">{f}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </Section>
        </div>
      )}
    </div>
  );
}
