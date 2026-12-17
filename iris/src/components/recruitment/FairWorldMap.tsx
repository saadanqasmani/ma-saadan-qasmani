import { useMemo } from 'react';
import { Badge } from '@/components/ui/badge';
import { useUniversity } from '@/contexts/UniversityContext';
import { NetworkMap, type MapPoint, type Tone } from '@/components/visual';
import { TONE } from '@/components/visual/tones';

type FairStatus = 'attended' | 'planned' | 'not_attending' | 'no_fairs';

interface CountryMapData {
  name: string;
  code: string;
  status: FairStatus;
  fairName?: string;
  date?: string;
}

const countries: CountryMapData[] = [
  // Attended (green)
  { name: 'Qatar', code: 'QA', status: 'attended', fairName: 'EDIS 8th Edition', date: 'Feb 2025' },
  { name: 'Saudi Arabia', code: 'SA', status: 'attended', fairName: 'EDIS KSA Education Fair', date: 'Mar 2025' },
  { name: 'Nigeria', code: 'NG', status: 'attended', fairName: 'CUEF Nigeria', date: 'Jan 2025' },
  { name: 'Turkey', code: 'TR', status: 'attended', fairName: 'Studyportals Türkiye', date: 'Apr 2025' },
  { name: 'Azerbaijan', code: 'AZ', status: 'attended', fairName: 'Baku Education Fair', date: 'Mar 2025' },
  { name: 'Iraq', code: 'IQ', status: 'attended', fairName: 'Erbil International Education', date: 'Feb 2025' },
  { name: 'Kazakhstan', code: 'KZ', status: 'attended', fairName: 'EAIE Almaty Roadshow', date: 'Nov 2024' },
  // Planned (blue)
  { name: 'UAE', code: 'AE', status: 'planned', fairName: 'GETEX Dubai', date: 'Sep 2025' },
  { name: 'Pakistan', code: 'PK', status: 'planned', fairName: 'CUEF Pakistan', date: 'Oct 2025' },
  { name: 'Egypt', code: 'EG', status: 'planned', fairName: 'Cairo Education Expo', date: 'Nov 2025' },
  { name: 'Indonesia', code: 'ID', status: 'planned', fairName: 'EHEF Indonesia', date: 'Oct 2025' },
  { name: 'Morocco', code: 'MA', status: 'planned', fairName: "Forum de l'Étudiant", date: 'Dec 2025' },
  { name: 'Kenya', code: 'KE', status: 'planned', fairName: 'Nairobi Education Fair', date: 'Jan 2026' },
  { name: 'Uzbekistan', code: 'UZ', status: 'planned', fairName: 'Tashkent Edu Expo', date: 'Feb 2026' },
  // Not attending (fairs exist, amber)
  { name: 'India', code: 'IN', status: 'not_attending', fairName: 'BMI India Roadshow', date: 'Nov 2025' },
  { name: 'Malaysia', code: 'MY', status: 'not_attending', fairName: 'Facon Education Fair', date: 'Mar 2026' },
  { name: 'Jordan', code: 'JO', status: 'not_attending', fairName: 'Amman Education Week', date: 'Apr 2026' },
  { name: 'UK', code: 'GB', status: 'not_attending', fairName: 'ICEF Higher Education', date: 'Sep 2025' },
  { name: 'Germany', code: 'DE', status: 'not_attending', fairName: 'EAIE Conference', date: 'Sep 2025' },
  { name: 'USA', code: 'US', status: 'not_attending', fairName: 'NAFSA Annual', date: 'May 2026' },
  { name: 'South Korea', code: 'KR', status: 'not_attending', fairName: 'Korean Edu Fair', date: 'Oct 2025' },
  { name: 'Bangladesh', code: 'BD', status: 'not_attending', fairName: 'Dhaka Edu Expo', date: 'Mar 2026' },
  { name: 'Ghana', code: 'GH', status: 'not_attending', fairName: 'Accra Study Abroad', date: 'Feb 2026' },
  { name: 'Ethiopia', code: 'ET', status: 'not_attending', fairName: 'Addis Education Fair', date: 'Apr 2026' },
  { name: 'Philippines', code: 'PH', status: 'not_attending', fairName: 'Manila Edu Expo', date: 'Nov 2025' },
  // No fairs (gray)
  { name: 'Turkmenistan', code: 'TM', status: 'no_fairs' },
  { name: 'Libya', code: 'LY', status: 'no_fairs' },
  { name: 'Iran', code: 'IR', status: 'no_fairs' },
  { name: 'Nepal', code: 'NP', status: 'no_fairs' },
  { name: 'Sri Lanka', code: 'LK', status: 'no_fairs' },
  { name: 'Kyrgyzstan', code: 'KG', status: 'no_fairs' },
  { name: 'Senegal', code: 'SN', status: 'no_fairs' },
  { name: 'Cameroon', code: 'CM', status: 'no_fairs' },
  { name: 'Tanzania', code: 'TZ', status: 'no_fairs' },
];

const statusColors: Record<FairStatus, { tone: Tone; label: string; weight: number }> = {
  attended: { tone: 'emerald', label: 'Attended', weight: 3 },
  planned: { tone: 'blue', label: 'Planned', weight: 2 },
  not_attending: { tone: 'amber', label: 'Fair exists, not attending', weight: 1.5 },
  no_fairs: { tone: 'slate', label: 'No major fairs', weight: 1 },
};

/**
 * Recruitment fair coverage on a real world map (Natural Earth country shapes).
 * Each pin sits in its country; hover, focus or tap shows the fair and date.
 */
export function FairWorldMap() {
  const { selectedUniversity } = useUniversity();

  const grouped = useMemo(() => {
    const g: Record<FairStatus, CountryMapData[]> = {
      attended: [], planned: [], not_attending: [], no_fairs: [],
    };
    countries.forEach((c) => g[c.status].push(c));
    return g;
  }, []);

  const points: MapPoint[] = useMemo(
    () =>
      countries.map((c) => {
        const cfg = statusColors[c.status];
        return {
          id: c.code,
          name: c.fairName ?? 'No major fairs',
          country: c.name,
          weight: cfg.weight,
          tone: cfg.tone,
          detail: [cfg.label, c.date].filter(Boolean).join(' · '),
        };
      }),
    []
  );

  return (
    <div className="space-y-4">
      {/* Legend */}
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-2">
        {(Object.keys(statusColors) as FairStatus[]).map((status) => (
          <div key={status} className="flex items-center gap-2 text-sm">
            <span className="h-3 w-3 rounded-full" style={{ background: TONE[statusColors[status].tone].fill }} />
            <span className="text-muted-foreground">{statusColors[status].label}</span>
            <Badge variant="outline" className="text-xs">{grouped[status].length}</Badge>
          </div>
        ))}
      </div>

      <NetworkMap
        points={points}
        homeCountry={selectedUniversity?.country}
        homeLabel={selectedUniversity?.name ?? 'Home'}
        arcs={false}
        unit="fair"
        height={380}
        tone="emerald"
      />
      <p className="text-center text-xs text-muted-foreground">Hover or tap a pin for the fair and its date.</p>

      {/* Country lists by category */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
        {(Object.keys(statusColors) as FairStatus[]).map((status) => (
          <div key={status} className="rounded-lg border p-3 space-y-2">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: TONE[statusColors[status].tone].fill }} />
              <h4 className="text-sm font-medium">{statusColors[status].label}</h4>
            </div>
            <div className="flex flex-wrap gap-1">
              {grouped[status].map((c) => (
                <Badge key={c.code} variant="outline" className="text-xs">
                  {c.name}
                </Badge>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
