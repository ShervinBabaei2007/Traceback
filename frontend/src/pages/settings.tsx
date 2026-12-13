import { Monitor, Moon, RefreshCw, RotateCcw, Server, Sun } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import {
  useSettings,
  type ContentWidth,
  type Density,
  type TextSize,
  type ThemePreference,
} from '@/components/settings-provider'
import { cn } from '@/lib/utils'

const themeOptions: { value: ThemePreference; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

const textSizeOptions: { value: TextSize; label: string; sample: string }[] = [
  { value: 'small', label: 'Small', sample: 'Aa' },
  { value: 'medium', label: 'Medium', sample: 'Aa' },
  { value: 'large', label: 'Large', sample: 'Aa' },
  { value: 'x-large', label: 'Extra large', sample: 'Aa' },
]

const densityOptions: { value: Density; label: string; description: string }[] = [
  { value: 'compact', label: 'Compact', description: 'Tighter spacing, more content on screen' },
  { value: 'comfortable', label: 'Comfortable', description: 'Balanced spacing (default)' },
  { value: 'spacious', label: 'Spacious', description: 'More breathing room between elements' },
]

const widthOptions: { value: ContentWidth; label: string }[] = [
  { value: 'narrow', label: 'Narrow' },
  { value: 'wide', label: 'Wide' },
  { value: 'full', label: 'Full width' },
]

function OptionGroup<T extends string>({
  label,
  value,
  options,
  onChange,
  renderLabel,
}: {
  label: string
  value: T
  options: { value: T; label: string; description?: string }[]
  onChange: (value: T) => void
  renderLabel?: (value: T, label: string) => React.ReactNode
}) {
  return (
    <div className="space-y-2" role="radiogroup" aria-label={label}>
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <div className="flex flex-wrap gap-2">
        {options.map((opt) => (
          <button
            key={opt.value}
            role="radio"
            aria-checked={value === opt.value}
            title={opt.description}
            onClick={() => onChange(opt.value)}
            className={cn(
              'rounded-lg border-2 px-4 py-2.5 text-base font-medium transition-colors',
              value === opt.value
                ? 'border-primary bg-primary/10 text-foreground'
                : 'border-input bg-background text-muted-foreground hover:border-primary/50 hover:text-foreground',
            )}
          >
            {renderLabel ? renderLabel(opt.value, opt.label) : opt.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function AiServerCard() {
  const { data: health, isFetching, refetch } = useQuery({
    queryKey: ['ai-health'],
    queryFn: api.aiHealth,
    refetchInterval: 30_000,
  })

  const status =
    health === undefined
      ? { label: 'Checking…', className: 'text-muted-foreground' }
      : health.available && health.model_available !== false
        ? { label: 'Connected', className: 'text-emerald-600' }
        : health.available
          ? { label: 'Connected — model not found', className: 'text-amber-600' }
          : { label: 'Unreachable — baseline analysis only', className: 'text-amber-600' }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          <Server className="h-5 w-5" aria-hidden />
          Local AI server
        </CardTitle>
        <CardDescription className="text-base">
          Optional. Configured with POLYSTRATA_URL and POLYSTRATA_MODEL in your
          .env file (any local OpenAI-compatible server works). Without it,
          Traceback uses its deterministic baseline analysis.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant="outline" className={status.className}>
            {status.label}
          </Badge>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={cn('h-4 w-4', isFetching && 'animate-spin')} aria-hidden />
            {isFetching ? 'Testing…' : 'Test connection'}
          </Button>
        </div>

        {health && (
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-medium text-muted-foreground">Endpoint</dt>
              <dd className="font-mono text-xs break-all">{health.endpoint ?? '—'}</dd>
            </div>
            <div>
              <dt className="font-medium text-muted-foreground">Configured model</dt>
              <dd className="font-mono text-xs break-all">{health.model_in_use}</dd>
            </div>
            {health.models.length > 0 && (
              <div className="sm:col-span-2">
                <dt className="font-medium text-muted-foreground">
                  Models offered by the server
                </dt>
                <dd className="font-mono text-xs break-all">
                  {health.models.join(', ')}
                </dd>
              </div>
            )}
          </dl>
        )}

        {health?.hint && (
          <p className="rounded-md bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            {health.hint}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

export function SettingsPage() {
  const settings = useSettings()

  return (
    <div className="space-density">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-base text-muted-foreground">
          Personalize the look and feel of Traceback. Changes apply immediately and are
          saved on this device.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Appearance</CardTitle>
          <CardDescription className="text-base">
            Theme, text size, and motion preferences.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <OptionGroup
            label="Theme"
            value={settings.theme}
            options={themeOptions}
            onChange={settings.setTheme}
            renderLabel={(_value, label) => {
              const opt = themeOptions.find((t) => t.value === _value)
              const Icon = opt?.icon
              return (
                <span className="flex items-center gap-2">
                  {Icon && <Icon className="h-5 w-5" aria-hidden />}
                  {label}
                </span>
              )
            }}
          />

          <OptionGroup
            label="Text size"
            value={settings.textSize}
            options={textSizeOptions}
            onChange={settings.setTextSize}
            renderLabel={(value, label) => (
              <span className="flex items-center gap-2">
                <span
                  aria-hidden
                  className={cn(
                    'font-semibold leading-none',
                    value === 'small' && 'text-sm',
                    value === 'medium' && 'text-base',
                    value === 'large' && 'text-lg',
                    value === 'x-large' && 'text-xl',
                  )}
                >
                  Aa
                </span>
                {label}
              </span>
            )}
          />

          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor="reduce-motion" className="text-base">
                Reduce motion
              </Label>
              <p className="text-sm text-muted-foreground">
                Minimize animations and transitions throughout the app.
              </p>
            </div>
            <Switch
              id="reduce-motion"
              checked={settings.reduceMotion}
              onCheckedChange={settings.setReduceMotion}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Layout</CardTitle>
          <CardDescription className="text-base">
            Density, content width, and sidebar visibility.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <OptionGroup
            label="Density"
            value={settings.density}
            options={densityOptions}
            onChange={settings.setDensity}
          />

          <OptionGroup
            label="Content width"
            value={settings.contentWidth}
            options={widthOptions}
            onChange={settings.setContentWidth}
          />

          <div className="flex items-center justify-between gap-4">
            <div className="space-y-0.5">
              <Label htmlFor="show-sidebar" className="text-base">
                Show sidebar
              </Label>
              <p className="text-sm text-muted-foreground">
                Display the navigation sidebar on wide screens.
              </p>
            </div>
            <Switch
              id="show-sidebar"
              checked={settings.showSidebar}
              onCheckedChange={settings.setShowSidebar}
            />
          </div>
        </CardContent>
      </Card>

      <AiServerCard />

      <div>
        <Button variant="outline" onClick={settings.reset}>
          <RotateCcw aria-hidden />
          Reset to defaults
        </Button>
      </div>
    </div>
  )
}