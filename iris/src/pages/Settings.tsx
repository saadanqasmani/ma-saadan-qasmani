import { PageHero, HeroStat } from '@/components/visual';
import { useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Settings as SettingsIcon, Sparkles, Loader2, Plug, WifiOff, Cpu, Download, Trash2, XCircle } from 'lucide-react';
import { useEffect, useState as useStateReact } from 'react';
import { Progress } from '@/components/ui/progress';
import { toast } from 'sonner';
import { getAIConfig, saveAIConfig, testAIConnection, AIConfig, AIProvider } from '@/lib/aiService';
import { CLAUDE_MODELS, DEFAULT_CLAUDE_MODEL } from '@/lib/claudeClient';
import { resetDemoData } from '@/data/demoSeed';
import { RefreshCw } from 'lucide-react';
import { ConnectEmailCard } from '@/components/email/ConnectEmail';

const PROVIDER_INFO: Record<Exclude<AIProvider, 'none'>, { label: string; defaultModel: string; keyHint: string; keyUrl: string }> = {
  claude: {
    label: 'Claude (Anthropic)',
    defaultModel: DEFAULT_CLAUDE_MODEL,
    keyHint: 'Connected through the IRIS server',
    keyUrl: '',
  },
  gemini: {
    label: 'Google Gemini',
    defaultModel: 'gemini-2.5-flash',
    keyHint: 'Free API key from Google AI Studio',
    keyUrl: 'https://aistudio.google.com/apikey',
  },
  openai: {
    label: 'ChatGPT (OpenAI)',
    defaultModel: 'gpt-4o-mini',
    keyHint: 'API key from the OpenAI platform',
    keyUrl: 'https://platform.openai.com/api-keys',
  },
};


interface LLMStatus {
  available: boolean;
  reason?: string;
  installed?: { id: string; file: string; sizeBytes: number }[];
  active?: string | null;
  downloading?: { id: string; pct: number } | null;
  totalRamGB?: number;
  modelsDir?: string;
  tiers?: { id: string; label: string; file: string; ram: string }[];
}

function LocalAICard() {
  const ai = typeof window !== 'undefined' ? window.iris?.ai : undefined;
  const [status, setStatus] = useStateReact<LLMStatus | null>(null);
  const [tier, setTier] = useStateReact('qwen2.5-7b');
  const [pct, setPct] = useStateReact<number | null>(null);
  const [busy, setBusy] = useStateReact(false);

  const refresh = async () => {
    if (!ai) return;
    try {
      setStatus((await ai.status()) as LLMStatus);
    } catch {
      setStatus({ available: false, reason: 'Could not reach the desktop AI runtime.' });
    }
  };

  useEffect(() => {
    refresh();
    if (!ai?.onProgress) return;
    const off = ai.onProgress((d: { pct: number }) => setPct(d.pct));
    return off;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The offline model only runs inside the desktop app.
  if (!ai) return null;

  const installed = status?.installed ?? [];
  const active = status?.active ?? null;
  const downloading = pct !== null && pct < 100;

  return (
    <Card className="border-l-4 border-l-primary">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Cpu className="h-5 w-5" /> IRIS Local AI (offline GPT)
        </CardTitle>
        <CardDescription>
          A real language model running on this computer. One-time download while online — after
          that, Otto works with genuine AI completely offline, and your data never leaves this
          machine.{status?.totalRamGB ? ` Detected RAM: ${status.totalRamGB} GB.` : ''}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {active ? (
          <div className="flex items-center gap-2 text-sm">
            <Badge className="bg-green-100 text-green-800 border-green-300" variant="outline">
              Ready
            </Badge>
            Model installed: <span className="font-medium">{active}</span> — Otto now answers
            with the local AI.
          </div>
        ) : (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Badge variant="outline">No model installed</Badge>
            Otto currently uses the built-in retrieval engine.
          </div>
        )}

        {downloading ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span>Downloading model… {pct}%</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={async () => {
                  await ai.cancel();
                  setPct(null);
                  refresh();
                }}
              >
                <XCircle className="h-4 w-4 mr-1" /> Cancel
              </Button>
            </div>
            <Progress value={pct ?? 0} />
          </div>
        ) : (
          <div className="flex flex-col md:flex-row gap-2">
            <Select value={tier} onValueChange={setTier}>
              <SelectTrigger className="md:w-96">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(status?.tiers ?? []).map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setPct(0);
                try {
                  const res = (await ai.download(tier)) as { error?: string };
                  if (res?.error) toast.error(res.error);
                  else toast.success('Model downloaded — IRIS Local AI is ready.');
                } finally {
                  setBusy(false);
                  setPct(null);
                  refresh();
                }
              }}
            >
              <Download className="h-4 w-4 mr-1" /> Download & enable
            </Button>
            {installed.length > 0 && (
              <Button
                variant="outline"
                onClick={async () => {
                  await ai.delete(installed[0].id);
                  toast.success('Model removed.');
                  refresh();
                }}
              >
                <Trash2 className="h-4 w-4 mr-1" /> Remove
              </Button>
            )}
          </div>
        )}

        <p className="text-xs text-muted-foreground">
          Advanced: any .gguf model file dropped into {status?.modelsDir || 'the models folder'} is
          detected automatically.
        </p>
      </CardContent>
    </Card>
  );
}

export default function Settings() {
  const [config, setConfig] = useState<AIConfig>(getAIConfig());
  const [testing, setTesting] = useState(false);

  const set = <K extends keyof AIConfig>(key: K, value: AIConfig[K]) =>
    setConfig((c) => ({ ...c, [key]: value }));

  const handleProviderChange = (provider: AIProvider) => {
    setConfig((c) => ({
      ...c,
      provider,
      model: provider === 'none' ? '' : PROVIDER_INFO[provider].defaultModel,
    }));
  };

  const handleSave = () => {
    saveAIConfig(config);
    toast.success(
      config.provider === 'none'
        ? 'AI switched off. Every feature keeps working with the IRIS built-in engine.'
        : `Saved: ${PROVIDER_INFO[config.provider].label}. IRIS falls back to the built-in engine when offline.`
    );
  };

  const handleTest = async () => {
    setTesting(true);
    try {
      const res = await testAIConnection(config);
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    } finally {
      setTesting(false);
    }
  };

  const info = config.provider !== 'none' ? PROVIDER_INFO[config.provider] : null;
  const isClaude = config.provider === 'claude';

  return (
    <div className="space-y-6 max-w-3xl">
      <PageHero icon={SettingsIcon} title="Settings" subtitle="Choose how IRIS thinks, and manage the sample data." tone="slate">
        <HeroStat icon={Sparkles} value={isClaude ? 'Claude' : info ? info.label : 'On-device'} label="AI engine" tone="violet" />
      </PageHero>

      <LocalAICard />

      <ConnectEmailCard />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5" /> AI
          </CardTitle>
          <CardDescription>
            Claude is connected for you. Nothing to install and no key to paste: requests go through
            IRIS&apos;s own server, which keeps the key private. If AI is unreachable, every feature keeps
            working with IRIS&apos;s built-in engine.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor="ai-provider">Provider</Label>
            <Select value={config.provider} onValueChange={(v) => handleProviderChange(v as AIProvider)}>
              <SelectTrigger id="ai-provider">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="claude">Claude (Anthropic), recommended</SelectItem>
                <SelectItem value="none">
                  <span className="flex items-center gap-2">
                    <WifiOff className="h-4 w-4" /> Built-in engine only (no AI)
                  </span>
                </SelectItem>
                <SelectItem value="gemini">Google Gemini, with your own key</SelectItem>
                <SelectItem value="openai">ChatGPT (OpenAI), with your own key</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {isClaude && (
            <div className="space-y-1">
              <Label htmlFor="claude-model">Model</Label>
              <Select value={config.model || DEFAULT_CLAUDE_MODEL} onValueChange={(v) => set('model', v)}>
                <SelectTrigger id="claude-model">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CLAUDE_MODELS.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                {CLAUDE_MODELS.find((m) => m.id === (config.model || DEFAULT_CLAUDE_MODEL))?.detail}
              </p>
            </div>
          )}

          {info && !isClaude && (
            <>
              <div className="space-y-1">
                <Label htmlFor="ai-key">API key</Label>
                <Input
                  id="ai-key"
                  type="password"
                  autoComplete="off"
                  value={config.apiKey}
                  onChange={(e) => set('apiKey', e.target.value)}
                  placeholder="Paste your API key"
                />
                <p className="text-xs text-muted-foreground">
                  {info.keyHint}:{' '}
                  <a href={info.keyUrl} target="_blank" rel="noreferrer" className="underline">
                    {info.keyUrl}
                  </a>
                  . The key is stored only in this browser.
                </p>
              </div>
              <div className="space-y-1">
                <Label htmlFor="ai-model">Model</Label>
                <Input
                  id="ai-model"
                  value={config.model}
                  onChange={(e) => set('model', e.target.value)}
                  placeholder={info.defaultModel}
                />
                <p className="text-xs text-muted-foreground">
                  Leave as <Badge variant="outline">{info.defaultModel}</Badge> unless you know you want a
                  different model.
                </p>
              </div>
            </>
          )}

          <div className="flex flex-wrap gap-2 justify-end">
            {info && (
              <Button variant="outline" onClick={handleTest} disabled={testing || (!isClaude && !config.apiKey)}>
                {testing ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1" />
                ) : (
                  <Plug className="h-4 w-4 mr-1" />
                )}
                Test connection
              </Button>
            )}
            <Button onClick={handleSave}>Save</Button>
          </div>
        </CardContent>
      </Card>

      <DemoDataCard />
    </div>
  );
}

function DemoDataCard() {
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <RefreshCw className="h-5 w-5" /> Demo data
        </CardTitle>
        <CardDescription>
          The sample network re-dates itself automatically every 60 days. Refresh it before a demo to
          make every date, renewal and academic year current. Records you entered yourself are never
          changed.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button
          variant="outline"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await resetDemoData();
              toast.success('Demo data refreshed — reloading…');
              setTimeout(() => window.location.reload(), 600);
            } catch (e) {
              toast.error(e instanceof Error ? e.message : 'Refresh failed');
              setBusy(false);
            }
          }}
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <RefreshCw className="h-4 w-4 mr-1" />}
          Refresh demo data
        </Button>
      </CardContent>
    </Card>
  );
}
