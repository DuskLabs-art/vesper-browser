import React, { useEffect, useRef, useState } from 'react';
import { X, Shield, RefreshCw, Zap, Lock, Info, Check, UserRound, Puzzle, KeyRound, Plus, Trash2, ExternalLink, Palette, Globe } from 'lucide-react';
import { useBrowserStore } from '../../store/browserStore';
import { activateBrowserProfile, checkForUpdates, chooseExtensionFolder, clearNativeSiteData, clearSavedPasswords, getSavedPasswords, getShieldStatus, installBrowserExtension, installDownloadedUpdate, listBrowserExtensions, listSitePermissions, openBrowserExtension, refreshShieldFilters, removeBrowserExtension, removeSavedPassword, selectDownloadPath, setPasswordManagerEnabled, setSitePermission, setVesperAsDefaultBrowser, subscribeShieldStatus, subscribeUpdates, type BrowserExtension, type SavedPasswordSummary, type ShieldStatus, type SitePermission, type SitePermissionRules, type UpdateStatus } from '../../lib/electronBridge';
import { SignInModal } from './SignInModal';
import { checkPasskeyAuthenticator } from '../../lib/webviewRegistry';
import { VESPER_GOLD_APPEARANCE } from '../../lib/appearanceThemes';

type Tab = 'browser' | 'shield' | 'sync' | 'performance' | 'customize' | 'privacy' | 'profiles' | 'passwords' | 'extensions' | 'about';

const NAV_ITEMS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'browser', label: 'Default browser', icon: <Globe className="w-4 h-4" /> },
  { id: 'shield',      label: 'Vesper Shield',  icon: <Shield   className="w-4 h-4" /> },
  { id: 'sync',        label: 'This device',    icon: <RefreshCw className="w-4 h-4" /> },
  { id: 'performance', label: 'Performance',    icon: <Zap      className="w-4 h-4" /> },
  { id: 'customize',   label: 'Customize',      icon: <Palette  className="w-4 h-4" /> },
  { id: 'privacy',     label: 'Data & Privacy', icon: <Lock     className="w-4 h-4" /> },
  { id: 'profiles',    label: 'Profiles',       icon: <UserRound className="w-4 h-4" /> },
  { id: 'passwords',   label: 'Passwords',      icon: <KeyRound className="w-4 h-4" /> },
  { id: 'extensions',  label: 'Extensions',     icon: <Puzzle   className="w-4 h-4" /> },
  { id: 'about',       label: 'About Vesper',   icon: <Info     className="w-4 h-4" /> },
];

const WINDOW_PALETTES = [
  { name: 'Vesper Gold', theme: 'vesper-gold', material: 'vesper-gold', sidebar: '#25282a', window: '#141719', accent: '#dda563' },
  { name: 'Slate Harmony', theme: 'vesper-gold', material: 'original-slate', sidebar: '#555865', window: '#242630', accent: '#b8c4dd' },
  { name: 'Vesper Plum', theme: 'obsidian-violet', material: 'vesper-plum', sidebar: '#2e223e', window: '#201629', accent: '#bd86ff' },
  { name: 'Midnight Blue', theme: 'vesper-ocean', material: 'vesper-plum', sidebar: '#244258', window: '#142330', accent: '#6bc5ff' },
  { name: 'Graphite', theme: 'vesper-gold', material: 'solid-color', sidebar: '#343943', window: '#1c1e23', accent: '#c2c8d4' },
] as const;

export const SettingsModal: React.FC = () => {
  const {
    settingsModalOpen, setSettingsModalOpen,
    shieldStats, setShieldLevel, toggleShield,
    userProfile,
    settings, updateSettings,
    history, clearHistory,
    profiles, activeProfileId, createProfile, switchProfile,
    activeTabId,
  } = useBrowserStore();

  const [activeTab, setActiveTab] = useState<Tab>('browser');
  const [signInOpen, setSignInOpen] = useState(false);
  const [siteDataStatus, setSiteDataStatus] = useState('');
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | { state: 'idle' | 'development' }>({ state: 'idle' });
  const [sitePermissions, setSitePermissions] = useState<SitePermissionRules>({});
  const [permissionOrigin, setPermissionOrigin] = useState('');
  const [extensionItems, setExtensionItems] = useState<BrowserExtension[]>([]);
  const [featureStatus, setFeatureStatus] = useState('');
  const [profileName, setProfileName] = useState('');
  const [passkeyStatus, setPasskeyStatus] = useState('');
  const [savedPasswords, setSavedPasswords] = useState<SavedPasswordSummary[]>([]);
  const [passwordManagerEnabled, setPasswordManagerEnabledState] = useState(true);
  const [passwordStatus, setPasswordStatus] = useState('');
  const [defaultBrowserStatus, setDefaultBrowserStatus] = useState('');
  const [shieldEngineStatus, setShieldEngineStatus] = useState<ShieldStatus | null>(null);

  useEffect(() => subscribeUpdates(setUpdateStatus), []);
  useEffect(() => subscribeShieldStatus(setShieldEngineStatus), []);
  useEffect(() => {
    if (!settingsModalOpen || activeTab !== 'shield') return;
    void getShieldStatus().then(setShieldEngineStatus);
  }, [settingsModalOpen, activeTab]);
  useEffect(() => { void listSitePermissions().then(setSitePermissions); }, [settingsModalOpen]);
  useEffect(() => { if (settingsModalOpen && activeTab === 'extensions') void listBrowserExtensions().then(setExtensionItems); }, [settingsModalOpen, activeTab]);
  useEffect(() => {
    if (!settingsModalOpen || activeTab !== 'passwords') return;
    void getSavedPasswords().then(result => { setSavedPasswords(result.items); setPasswordManagerEnabledState(result.enabled); setPasswordStatus(''); }).catch(error => setPasswordStatus(error instanceof Error ? error.message : 'Could not open saved passwords.'));
  }, [settingsModalOpen, activeTab, activeProfileId]);

  if (!settingsModalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop"
      style={{ backgroundColor: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(6px)' }}
      onClick={() => setSettingsModalOpen(false)}
    >
      <SignInModal open={signInOpen} onClose={() => setSignInOpen(false)} />
      <div
        className="vesper-settings-card modal-content flex overflow-hidden"
        style={{
          width: 720, height: 500,
          backgroundColor: '#111318',
          border: '1px solid #252132',
          borderRadius: 12,
          boxShadow: '0 32px 80px rgba(0,0,0,0.8), 0 0 0 1px rgba(139,92,246,0.08)',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* ── Left nav ── */}
        <div
          className="vesper-settings-nav flex flex-col shrink-0"
          style={{ width: 190, backgroundColor: '#0e0d14', borderRight: '1px solid #1e1a2b' }}
        >
          {/* Modal title */}
          <div className="flex items-center gap-2.5 px-4 py-4" style={{ borderBottom: '1px solid #1e1a2b' }}>
            <Settings20 />
            <span className="text-[14px] font-semibold" style={{ color: '#f1eff5' }}>Settings & Preferences</span>
          </div>

          {/* Nav items */}
          <nav className="flex flex-col gap-0.5 p-2 flex-1">
            {NAV_ITEMS.map(item => (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className="flex items-center gap-3 px-3 py-2 rounded-md text-left transition-colors w-full"
                style={activeTab === item.id
                  ? { backgroundColor: 'color-mix(in srgb, var(--vesper-accent) 12%, #202224)', color: 'var(--vesper-accent)', borderLeft: '2px solid var(--vesper-accent)', paddingLeft: 10 }
                  : { color: '#9b94ab', borderLeft: '2px solid transparent', paddingLeft: 10 }
                }
                onMouseEnter={e => { if (activeTab !== item.id) (e.currentTarget as HTMLElement).style.backgroundColor = '#16141f'; }}
                onMouseLeave={e => { if (activeTab !== item.id) (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent'; }}
              >
                <span style={{ color: activeTab === item.id ? 'var(--vesper-accent)' : '#89847c' }}>{item.icon}</span>
                <span className="text-[13px] font-medium">{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        {/* ── Right content ── */}
        <div className="flex-1 flex flex-col min-w-0">
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4" style={{ borderBottom: '1px solid #1e1a2b' }}>
            <h2 className="text-[16px] font-semibold" style={{ color: '#f1eff5' }}>
              {NAV_ITEMS.find(n => n.id === activeTab)?.label}
            </h2>
            <button
              onClick={() => setSettingsModalOpen(false)}
              className="close-btn w-7 h-7 flex items-center justify-center rounded-md transition-colors"
              style={{ color: '#6e6880' }}
              onMouseEnter={e => { (e.currentTarget as HTMLElement).style.backgroundColor = '#1e1a2b'; (e.currentTarget as HTMLElement).style.color = '#f1eff5'; }}
              onMouseLeave={e => { (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent'; (e.currentTarget as HTMLElement).style.color = '#6e6880'; }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto px-6 py-5" style={{ scrollbarWidth: 'thin', scrollbarColor: '#27272a transparent' }}>

            {activeTab === 'browser' && (
              <div className="space-y-5 animate-fade-in">
                <p className="text-[13px] leading-relaxed" style={{ color: '#9b94ab' }}>
                  Choose which browser opens links from other apps.
                </p>
                <Row
                  label="Default browser"
                  description={defaultBrowserStatus || (window.electronAPI?.platform === 'win32' ? 'Open Windows Default apps, search for Vesper, and choose it for web links.' : 'Use Vesper when you open web links from other apps.')}
                  right={
                    <button
                      onClick={async () => {
                        try {
                          const result = await setVesperAsDefaultBrowser();
                          setDefaultBrowserStatus(result.settingsOpened ? 'Choose Vesper in Windows Default apps. If it is missing, install Vesper using the Setup installer.' : result.registered ? 'Vesper is registered as a browser.' : 'Open your system default browser settings.');
                        } catch (error) {
                          setDefaultBrowserStatus(error instanceof Error ? error.message : 'Could not open Default apps settings.');
                        }
                      }}
                      className="px-4 py-1.5 rounded-md text-[13px] font-medium transition-colors"
                      style={{ backgroundColor: 'color-mix(in srgb, var(--vesper-accent) 10%, #202224)', color: 'var(--vesper-accent)', border: '1px solid color-mix(in srgb, var(--vesper-accent) 25%, transparent)' }}
                    >
                      {window.electronAPI?.platform === 'win32' ? 'Open Default apps' : 'Set as default'}
                    </button>
                  }
                />
              </div>
            )}

            {/* ── SHIELD ── */}
            {activeTab === 'shield' && (
              <div className="space-y-5 animate-fade-in">
                <p className="text-[13px] leading-relaxed" style={{ color: '#9b94ab' }}>
                  Vesper uses Ghostery’s bundled filter rules to stop matching ad and tracking requests before they reach a page. Filter updates arrive with Vesper app updates.
                </p>

                <div className="flex items-center justify-between gap-3 rounded-xl px-3 py-2.5" style={{ background: '#17151e', border: '1px solid #2b2635' }}>
                  <div className="min-w-0">
                    <p className="text-xs font-medium" style={{ color: '#ddd7e8' }}>Filter engine</p>
                    <p className="mt-0.5 text-[11px]" style={{ color: shieldEngineStatus?.state === 'ready' ? '#75d9ad' : shieldEngineStatus?.state === 'unavailable' ? '#e998a2' : '#aaa2b5' }}>
                      {!shieldEngineStatus || shieldEngineStatus.state === 'loading' ? 'Loading filter rules…' : shieldEngineStatus.state === 'unavailable' ? 'Unavailable — protection is not filtering requests' : shieldStats.enabled ? `${shieldStats.shieldLevel} protection is active` : 'Loaded; protection is turned off'}
                    </p>
                  </div>
                  {shieldEngineStatus?.state === 'unavailable' && <button type="button" onClick={async () => setShieldEngineStatus(await refreshShieldFilters())} className="shrink-0 rounded-lg px-3 py-1.5 text-[11px] font-semibold" style={{ color: '#e8d9ff', background: '#332342', border: '1px solid #5b3a79' }}>Retry filters</button>}
                </div>

                {/* Shield toggle row */}
                <Row
                  label="Shield Active"
                  description={shieldStats.enabled ? 'Protection is on' : 'Protection is off'}
                  right={
                    <Toggle active={shieldStats.enabled} onToggle={toggleShield} />
                  }
                />

                {/* Level picker */}
                <div className="space-y-1.5">
                  {(['Strict', 'Balanced', 'Permissive'] as const).map(level => (
                    <LevelRow
                      key={level}
                      label={level}
                      tag={level === 'Strict' ? 'Recommended' : undefined}
                      description={
                        level === 'Strict' ? 'Blocks ads and known trackers using the full filter set.' :
                        level === 'Balanced' ? 'Blocks ads with a lighter list; more trackers may load.' :
                        'Turns network filtering off for this profile.'
                      }
                      active={shieldStats.shieldLevel === level}
                      onSelect={() => setShieldLevel(level)}
                    />
                  ))}
                </div>

                {/* Stats */}
                <div className="space-y-1 pt-2" style={{ borderTop: '1px solid #1e1a2b' }}>
                  <StatRow label="Requests Blocked" value={String(shieldStats.blockedRequests)} color="var(--vesper-accent)" />
                </div>
              </div>
            )}

            {/* ── SYNC ── */}
            {activeTab === 'sync' && (
              <div className="space-y-5 animate-fade-in">
                <p className="text-[13px] leading-relaxed" style={{ color: '#9b94ab' }}>
                  Vesper has no cloud account. Tabs, bookmarks, and history stay on this PC. Sign into websites inside the page itself.
                </p>
                <Row
                  label={userProfile.isGuest ? 'This device' : userProfile.name}
                  description={userProfile.isGuest ? 'Local guest profile' : 'Saved on this PC only'}
                  left={
                    <div className="w-9 h-9 rounded-full flex items-center justify-center font-bold text-[13px] shrink-0"
                      style={{ backgroundColor: '#62259b', color: '#e9ddff' }}>
                      {userProfile.isGuest ? 'G' : userProfile.initials}
                    </div>
                  }
                  right={
                    <button
                      onClick={() => setSignInOpen(true)}
                      className="px-4 py-1.5 rounded-md text-[13px] font-medium transition-colors"
                      style={{ backgroundColor: 'color-mix(in srgb, var(--vesper-accent) 10%, #202224)', color: 'var(--vesper-accent)', border: '1px solid color-mix(in srgb, var(--vesper-accent) 25%, transparent)' }}
                    >
                      {userProfile.isGuest ? 'Set name' : 'Edit'}
                    </button>
                  }
                />
                <Row
                  label="Import browser data"
                  description="Run setup again to scan Chrome, Arc, Brave, or Edge."
                  right={
                    <button
                      onClick={() => {
                        setSettingsModalOpen(false);
                        window.dispatchEvent(new Event('vesper:run-setup'));
                      }}
                      className="px-4 py-1.5 rounded-md text-[13px] font-medium transition-colors"
                      style={{ backgroundColor: 'color-mix(in srgb, var(--vesper-accent) 10%, #202224)', color: 'var(--vesper-accent)', border: '1px solid color-mix(in srgb, var(--vesper-accent) 25%, transparent)' }}
                    >
                      Run setup
                    </button>
                  }
                />
              </div>
            )}

            {/* ── PERFORMANCE ── */}
            {activeTab === 'performance' && (
              <div className="space-y-5 animate-fade-in">
                <div>
                  <SectionLabel>Default Search Engine</SectionLabel>
                  <div className="flex gap-2 mt-2">
                    {(['duckduckgo', 'google', 'brave'] as const).map(eng => (
                      <ChoiceChip
                        key={eng}
                        label={eng === 'duckduckgo' ? 'DuckDuckGo' : eng === 'google' ? 'Google' : 'Brave'}
                        active={settings.defaultSearchEngine === eng}
                        onSelect={() => updateSettings({ defaultSearchEngine: eng })}
                      />
                    ))}
                  </div>
                </div>
                <Row
                  label="Restore tabs on startup"
                  description="Pick up where you left off"
                  right={<Toggle active={settings.restoreTabsOnStartup} onToggle={() => updateSettings({ restoreTabsOnStartup: !settings.restoreTabsOnStartup })} />}
                />
                <Row
                  label="Download folder"
                  description={settings.downloadPath || 'System default'}
                  right={
                    <button
                      onClick={async () => {
                        const next = await selectDownloadPath();
                        if (next) updateSettings({ downloadPath: next });
                      }}
                      className="px-3 py-1.5 rounded-md text-[12px]"
                      style={{ backgroundColor: 'color-mix(in srgb, var(--vesper-accent) 10%, #202224)', color: 'var(--vesper-accent)', border: '1px solid color-mix(in srgb, var(--vesper-accent) 25%, transparent)' }}
                    >
                      Change
                    </button>
                  }
                />
                <div>
                  <SectionLabel>Tracker Blocking Level</SectionLabel>
                  <div className="flex gap-2 mt-2">
                    {(['standard', 'strict'] as const).map(lvl => (
                      <ChoiceChip
                        key={lvl}
                        label={lvl.charAt(0).toUpperCase() + lvl.slice(1)}
                        active={settings.trackerBlocking === lvl}
                        onSelect={() => updateSettings({ trackerBlocking: lvl })}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* ── CUSTOMIZE ── */}
            {activeTab === 'customize' && (
              <div className="space-y-5 animate-fade-in">
                <div>
                  <SectionLabel>Color mood</SectionLabel>
                  <p className="text-xs mt-1.5 mb-3" style={{ color: '#9b94ab' }}>Choose the accent and surface treatment used across Vesper.</p>
                  <div className="grid grid-cols-3 gap-2">
                    {([
                      { id: 'vesper-gold', label: 'Vesper Gold', colors: ['#141719', '#393733', '#dda563'] },
                      { id: 'obsidian-violet', label: 'Violet Orbit', colors: ['#120d1a', '#322044', '#bd86ff'] },
                      { id: 'vesper-coral', label: 'Rose Nebula', colors: ['#1a1018', '#452431', '#ff82a1'] },
                      { id: 'vesper-ocean', label: 'Arctic Blue', colors: ['#0d141d', '#1d3446', '#6bc5ff'] },
                    ] as const).map(theme => {
                      const selected = (settings.theme || 'vesper-gold') === theme.id;
                      const appearances = {
                        'vesper-gold': VESPER_GOLD_APPEARANCE,
                        'obsidian-violet': { theme: 'obsidian-violet', sidebarMaterial: 'vesper-plum', sidebarColor: '#2e223e', windowColor: '#201629', adaptiveWindow: false, accentColor: '#bd86ff' },
                        'vesper-coral': { theme: 'vesper-coral', sidebarMaterial: 'vesper-plum', sidebarColor: '#4a2e40', windowColor: '#1a1018', adaptiveWindow: false, accentColor: '#ff82a1' },
                        'vesper-ocean': { theme: 'vesper-ocean', sidebarMaterial: 'vesper-plum', sidebarColor: '#244258', windowColor: '#142330', adaptiveWindow: false, accentColor: '#6bc5ff' },
                      } as const;
                      return <button key={theme.id} type="button" onClick={() => updateSettings(appearances[theme.id])} className="customize-theme-card" aria-pressed={selected}>
                        <span className="customize-theme-preview" style={{ background: `linear-gradient(135deg, ${theme.colors[0]}, ${theme.colors[1]})`, borderColor: selected ? theme.colors[2] : 'rgba(255,255,255,.1)' }}>
                          <i style={{ backgroundColor: theme.colors[2] }} /><i style={{ backgroundColor: `${theme.colors[2]}55` }} />
                        </span>
                        <span className="customize-theme-label">{theme.label}</span>
                        {selected && <Check className="customize-theme-check" style={{ color: theme.colors[2] }} />}
                      </button>;
                    })}
                  </div>
                  <div className="customize-accent-panel">
                    <div className="flex items-center justify-between gap-3">
                      <div><strong>Accent color</strong><small>Apply your favorite highlight color</small></div>
                      <label className="customize-color-input" title="Choose a custom accent color">
                        <input aria-label="Custom accent color" type="color" value={settings.accentColor || '#dda563'} onChange={event => updateSettings({ accentColor: event.target.value })} />
                        <span>{(settings.accentColor || '#dda563').toUpperCase()}</span>
                      </label>
                    </div>
                    <div className="customize-color-swatches" aria-label="Accent color presets">
                      {[
                        ['Gold', '#dda563'], ['Violet', '#bd86ff'], ['Lavender', '#d0a8ff'], ['Rose', '#ff82a1'], ['Coral', '#ff8a65'],
                        ['Amber', '#f5b942'], ['Lime', '#a3d977'], ['Mint', '#65d6ad'], ['Teal', '#42c5c7'],
                        ['Sky', '#6bc5ff'], ['Blue', '#7596ff'], ['Pink', '#f17bd3'], ['White', '#e4e4ed'],
                      ].map(([name, color]) => <button key={color} type="button" title={`${name} ${color}`} aria-label={`${name} accent`} aria-pressed={(settings.accentColor || '#dda563').toLowerCase() === color} onClick={() => updateSettings({ accentColor: color })} style={{ backgroundColor: color }} />)}
                    </div>
                  </div>
                </div>
                <div className="customize-section-divider" />
                <div>
                  <SectionLabel>Sidebar style</SectionLabel>
                  <p className="text-xs mt-1.5 mb-3" style={{ color: '#9b94ab' }}>Choose the grain and surface color for the sidebar, toolbar and frame.</p>
                  <div className="customize-segmented mb-3" aria-label="Sidebar layout">
                    {(['classic', 'compact', 'cards'] as const).map(layout => <button key={layout} type="button" aria-pressed={(settings.sidebarLayout || 'classic') === layout} onClick={() => updateSettings({ sidebarLayout: layout })}>{layout.charAt(0).toUpperCase() + layout.slice(1)}</button>)}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      { id: 'vesper-gold', label: 'Gold Grain', detail: 'Warm charcoal finish', color: '#25282a' },
                      { id: 'vesper-plum', label: 'Plum Grain', detail: 'Textured plum finish', color: '#2e223e' },
                      { id: 'original-slate', label: 'Slate Grain', detail: 'Original gray grain', color: '#555865' },
                      { id: 'clear-glass', label: 'Frosted Glass', detail: 'Soft, translucent finish', color: '#343247' },
                      { id: 'soft-gradient', label: 'Color Wash', detail: 'A gentle tinted gradient', color: '#392b52' },
                      { id: 'solid-color', label: 'Matte Color', detail: 'Clean solid surface', color: '#292631' },
                    ] as const).map(material => {
                      const selected = (settings.sidebarMaterial || 'vesper-gold') === material.id;
                      return <button
                        key={material.id}
                        type="button"
                        className="sidebar-material-choice"
                        aria-pressed={selected}
                        onClick={() => updateSettings({ sidebarMaterial: material.id, sidebarColor: material.color })}
                      >
                        <span className={`sidebar-material-swatch ${material.id}`} style={{ backgroundColor: material.color }} />
                        <span className="sidebar-material-copy"><strong>{material.label}</strong><small>{material.detail}</small></span>
                        {selected && <Check className="sidebar-material-check" />}
                      </button>;
                    })}
                  </div>
                  <div className="customize-accent-panel mt-3">
                    <div className="flex items-center justify-between gap-3">
                      <div><strong>Sidebar color</strong><small>Choose a preset or any custom tint</small></div>
                      <label className="customize-color-input" title="Choose a custom sidebar color">
                        <input aria-label="Custom sidebar color" type="color" value={settings.sidebarColor || '#25282a'} onChange={event => updateSettings({ sidebarColor: event.target.value })} />
                        <span>{(settings.sidebarColor || '#25282a').toUpperCase()}</span>
                      </label>
                    </div>
                    <div className="customize-color-swatches" aria-label="Sidebar color presets">
                      {[
                        ['Charcoal', '#25282a'], ['Vesper Plum', '#2e223e'], ['Slate', '#555865'], ['Graphite', '#343943'], ['Midnight', '#1b2034'],
                        ['Ocean', '#244258'], ['Teal', '#244a48'], ['Rose', '#4a2e40'], ['Berry', '#49294f'],
                        ['Forest', '#294237'], ['Mocha', '#4b3b32'], ['Copper', '#624338'], ['Indigo', '#34346a'],
                      ].map(([name, color]) => <button key={color} type="button" title={`${name} ${color}`} aria-label={`${name} sidebar color`} aria-pressed={(settings.sidebarColor || '#25282a').toLowerCase() === color} onClick={() => updateSettings({ sidebarColor: color })} style={{ backgroundColor: color }} />)}
                    </div>
                  </div>
                  <div className="space-y-2 mt-3">
                    <Row
                      label="Fine grain texture"
                      description="Add a subtle paper-like grain over the sidebar surface"
                      right={<Toggle active={settings.sidebarTexture !== false} onToggle={() => updateSettings({ sidebarTexture: settings.sidebarTexture === false })} />}
                    />
                  </div>
                  <div className="customize-range-stack mt-3">
                    <CustomizeRange label="Sidebar transparency" value={settings.sidebarOpacity ?? 72} min={20} max={95} suffix="%" onChange={value => updateSettings({ sidebarOpacity: value })} />
                    <CustomizeRange label="Grain amount" value={settings.grainStrength ?? 30} min={0} max={100} suffix="%" onChange={value => updateSettings({ grainStrength: value })} />
                    <CustomizeRange label="Corner roundness" value={settings.cornerRadius ?? 10} min={2} max={20} suffix="px" onChange={value => updateSettings({ cornerRadius: value })} />
                  </div>
                </div>
                <div className="customize-section-divider" />
                <div>
                  <SectionLabel>Window palettes</SectionLabel>
                  <p className="text-xs mt-1.5 mb-3" style={{ color: '#9b94ab' }}>Coordinate your sidebar and window backgrounds.</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" className="sidebar-material-choice" aria-pressed={settings.adaptiveWindow !== false} onClick={() => updateSettings({ adaptiveWindow: true, windowColor: '' })}>
                      <span className="palette-preview" style={{ background: 'linear-gradient(120deg, var(--vesper-accent, #dda563), #15151e)' }} />
                      <span className="sidebar-material-copy"><strong>Adaptive Tint</strong><small>Follows your sidebar color</small></span>
                    </button>
                    {WINDOW_PALETTES.map(palette => <button key={palette.name} type="button" className="sidebar-material-choice"
                      aria-pressed={settings.adaptiveWindow === false && settings.sidebarColor === palette.sidebar && settings.windowColor === palette.window}
                      onClick={() => updateSettings({ theme: palette.theme, sidebarMaterial: palette.material, sidebarColor: palette.sidebar, windowColor: palette.window, accentColor: palette.accent, adaptiveWindow: false })}>
                      <span className="palette-preview" style={{ background: `linear-gradient(120deg, ${palette.sidebar} 40%, ${palette.window} 40%)` }} />
                      <span className="sidebar-material-copy"><strong>{palette.name}</strong><small>Matching color palette</small></span>
                    </button>)}
                  </div>
                  <div className="space-y-2 mt-3">
                    <Row label="Adaptive tint" description="Match the window hue to the sidebar automatically"
                      right={<Toggle active={settings.adaptiveWindow !== false} onToggle={() => updateSettings({ adaptiveWindow: settings.adaptiveWindow === false, windowColor: settings.adaptiveWindow === false ? '' : '#141719' })} />} />
                    {settings.adaptiveWindow !== false && <CustomizeRange label="Color harmony" value={settings.colorHarmony ?? 0} min={0} max={100} suffix="%" onChange={value => updateSettings({ colorHarmony: value })} />}
                  </div>
                </div>
                <div className="customize-section-divider" />
                <div>
                  <SectionLabel>Main window color</SectionLabel>
                  <p className="text-xs mt-1.5 mb-3" style={{ color: '#9b94ab' }}>Set the background for Vesper’s new tab and internal window surfaces.</p>
                  <div className="customize-accent-panel">
                    <div className="flex items-center justify-between gap-3">
                      <div><strong>Window background</strong><small>{settings.windowColor ? 'Custom color' : 'Following color mood'}</small></div>
                      <label className="customize-color-input">
                        <input aria-label="Custom main window color" type="color" value={settings.windowColor || '#141719'} onChange={event => updateSettings({ windowColor: event.target.value, adaptiveWindow: false })} />
                        <span>{(settings.windowColor || '#141719').toUpperCase()}</span>
                      </label>
                    </div>
                    <div className="customize-color-swatches" aria-label="Main window colors">
                      {[
                        ['Charcoal', '#141719'], ['Obsidian', '#101116'], ['Plum', '#201529'], ['Ocean', '#102331'], ['Forest', '#17291f'],
                        ['Rose', '#301b25'], ['Graphite', '#24262d'], ['Midnight', '#151a30'], ['Mocha', '#30251f'],
                      ].map(([name, color]) => <button key={color} type="button" aria-label={name + ' window color'} title={name} aria-pressed={settings.adaptiveWindow === false && settings.windowColor === color} onClick={() => updateSettings({ windowColor: color, adaptiveWindow: false })} style={{ backgroundColor: color }} />)}
                    </div>
                    <button type="button" className="window-color-reset" onClick={() => updateSettings({ windowColor: '', adaptiveWindow: true, colorHarmony: 0 })}>Reset to adaptive tint</button>
                  </div>
                </div>
                <div className="customize-section-divider" />
                <div>
                  <SectionLabel>Interface density</SectionLabel>
                  <p className="text-xs mt-1.5 mb-2" style={{ color: '#9b94ab' }}>Choose how much space controls use.</p>
                  <div className="customize-segmented">
                    {(['comfortable', 'compact'] as const).map(density => <button key={density} type="button" aria-pressed={(settings.uiDensity || 'comfortable') === density} onClick={() => updateSettings({ uiDensity: density })}>{density === 'comfortable' ? 'Comfortable' : 'Compact'}</button>)}
                  </div>
                </div>
                <div className="customize-section-divider" />
                <div>
                  <SectionLabel>New tab</SectionLabel>
                  <div className="space-y-2 mt-3">
                    <Row
                      label="Vesper logo"
                      description="Show the Vesper mark above search"
                      right={<Toggle active={settings.showNewTabLogo !== false} onToggle={() => updateSettings({ showNewTabLogo: settings.showNewTabLogo === false })} />}
                    />
                    <Row
                      label="Tagline"
                      description="Show the short welcome line"
                      right={<Toggle active={settings.showNewTabTagline !== false} onToggle={() => updateSettings({ showNewTabTagline: settings.showNewTabTagline === false })} />}
                    />
                    <Row
                      label="Privacy status"
                      description="Show the private session note under search"
                      right={<Toggle active={settings.showPrivacyStatus !== false} onToggle={() => updateSettings({ showPrivacyStatus: settings.showPrivacyStatus === false })} />}
                    />
                    <Row
                      label="Quick links"
                      description="Show your pinned everyday sites on new tabs"
                      right={<Toggle active={settings.showQuickLinks !== false} onToggle={() => updateSettings({ showQuickLinks: settings.showQuickLinks === false })} />}
                    />
                    <Row
                      label="Recently visited"
                      description="Show a short list of recent pages"
                      right={<Toggle active={settings.showRecentlyVisited !== false} onToggle={() => updateSettings({ showRecentlyVisited: settings.showRecentlyVisited === false })} />}
                    />
                  </div>
                </div>
                <div className="customize-section-divider" />
                <Row
                  label="Reduce motion"
                  description="Tone down interface transitions and animated effects"
                  right={<Toggle active={settings.reduceMotion === true} onToggle={() => updateSettings({ reduceMotion: !settings.reduceMotion })} />}
                />
              </div>
            )}

            {/* ── PRIVACY ── */}
            {activeTab === 'privacy' && (
              <div className="space-y-3 animate-fade-in">
                <Row
                  label="Browsing History"
                  description={`${history.length} entries stored locally`}
                  right={
                    <DangerButton label="Clear History" onClick={clearHistory} />
                  }
                />
                <Row
                  label="Site cookies & cache"
                  description={siteDataStatus || 'Clears website logins, cookies, cache, and offline site data'}
                  right={
                    <DangerButton
                      label="Clear site data"
                      onClick={async () => {
                        setSiteDataStatus('Clearing site data…');
                        try {
                          await clearNativeSiteData();
                          setSiteDataStatus('Website cookies and cache cleared.');
                        } catch {
                          setSiteDataStatus('Could not clear site data. Please try again.');
                        }
                      }}
                      danger
                    />
                  }
                />
                <Row
                  label="Vesper library"
                  description="Removes locally saved bookmarks, history, and download records"
                  right={
                    <DangerButton
                      label="Reset library"
                      onClick={() => {
                        if (window.confirm('Reset Vesper bookmarks, history, and download records on this device?')) {
                          useBrowserStore.setState({ history: [], bookmarks: [], bookmarkFolders: [], downloads: [] });
                        }
                      }}
                      danger
                    />
                  }
                />
                <div className="pt-4 mt-2 space-y-3" style={{ borderTop: '1px solid #1e1a2b' }}>
                  <div>
                    <p className="text-[13px] font-medium" style={{ color: '#f1eff5' }}>Site permissions</p>
                    <p className="text-[12px] mt-1 leading-relaxed" style={{ color: '#9b94ab' }}>Notifications, location, camera, microphone, and clipboard access are blocked until you allow a specific site. Requests also appear as a prompt while browsing.</p>
                  </div>
                  <form
                    className="flex gap-2"
                    onSubmit={event => {
                      event.preventDefault();
                      try {
                        setPermissionOrigin(new URL(permissionOrigin).origin);
                      } catch {
                        setPermissionOrigin('');
                      }
                    }}
                  >
                    <input
                      value={permissionOrigin}
                      onChange={event => setPermissionOrigin(event.target.value)}
                      placeholder="https://example.com"
                      className="flex-1 h-9 px-3 rounded-lg text-xs outline-none"
                      style={{ backgroundColor: '#13151a', color: '#f1eff5', border: '1px solid #2b2738' }}
                    />
                    <button type="submit" className="px-3 rounded-lg text-xs" style={{ backgroundColor: 'color-mix(in srgb, var(--vesper-accent) 10%, #202224)', color: 'var(--vesper-accent)', border: '1px solid color-mix(in srgb, var(--vesper-accent) 25%, transparent)' }}>Manage</button>
                  </form>
                  {permissionOrigin && /^https?:\/\//.test(permissionOrigin) && (
                    <PermissionControls
                      origin={permissionOrigin}
                      allowed={sitePermissions[permissionOrigin] ?? []}
                      onChange={async (permission, allowed) => setSitePermissions(await setSitePermission(permissionOrigin, permission, allowed))}
                    />
                  )}
                  {Object.keys(sitePermissions).length > 0 && (
                    <div className="space-y-2">
                      {Object.entries(sitePermissions).map(([origin, permissions]) => (
                        <PermissionControls
                          key={origin}
                          origin={origin}
                          allowed={permissions}
                          compact
                          onChange={async (permission, allowed) => setSitePermissions(await setSitePermission(origin, permission, allowed))}
                        />
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'profiles' && (
              <div className="space-y-4 animate-fade-in">
                <p className="text-[13px] leading-relaxed" style={{ color: '#9b94ab' }}>Each profile has its own cookies, sign-ins, bookmarks, history, and open tabs on this device.</p>
                {profiles.map(profile => (
                  <div key={profile.id} className="flex items-center justify-between gap-3 rounded-xl p-3" style={{ backgroundColor: profile.id === activeProfileId ? '#201a30' : '#13151a', border: `1px solid ${profile.id === activeProfileId ? '#7045a9' : '#252132'}` }}>
                    <div className="min-w-0"><p className="text-sm font-medium text-white truncate">{profile.name}{profile.id === 'default' ? ' · Default' : ''}</p><p className="text-[11px] mt-1" style={{ color: '#8f899e' }}>Separate website data and sign-ins</p></div>
                    {profile.id === activeProfileId ? <span className="text-xs" style={{ color: '#b996ff' }}>In use</span> : <button className="px-3 py-1.5 rounded-lg text-xs" style={{ backgroundColor: '#332449', color: '#e8dcff' }} onClick={async () => { setFeatureStatus('Switching profile…'); try { await activateBrowserProfile(profile.id); switchProfile(profile.id); useBrowserStore.getState().ensureActiveTab(); setFeatureStatus('Profile switched.'); } catch (error) { setFeatureStatus(error instanceof Error ? error.message : 'Could not switch profile.'); } }}>Switch</button>}
                  </div>
                ))}
                <form className="flex gap-2 pt-2" onSubmit={async event => { event.preventDefault(); const created = createProfile(profileName); if (!created) return; setProfileName(''); try { await activateBrowserProfile(created.id); useBrowserStore.getState().ensureActiveTab(); setFeatureStatus(`Created ${created.name}.`); } catch (error) { setFeatureStatus(error instanceof Error ? error.message : 'Could not open profile.'); } }}>
                  <input value={profileName} onChange={event => setProfileName(event.target.value)} placeholder="New profile name" maxLength={32} className="flex-1 h-9 px-3 rounded-lg text-xs outline-none" style={{ backgroundColor: '#13151a', color: '#f1eff5', border: '1px solid #2b2738' }} />
                  <button className="px-3 rounded-lg text-xs flex items-center gap-1.5" style={{ backgroundColor: '#6d3bd7', color: '#fff' }}><Plus className="w-3.5 h-3.5" />Create</button>
                </form>
                <p className="text-xs" style={{ color: '#9b94ab' }}>{featureStatus}</p>
              </div>
            )}

            {activeTab === 'passwords' && (
              <div className="space-y-4 animate-fade-in">
                <div className="rounded-xl p-3" style={{ backgroundColor: 'rgba(139,92,246,.08)', border: '1px solid rgba(139,92,246,.2)' }}>
                  <p className="text-[13px] font-medium" style={{ color: '#e7ddff' }}>Saved on this device</p>
                  <p className="text-xs mt-1 leading-relaxed" style={{ color: '#aaa2b8' }}>Vesper encrypts saved passwords with your operating system’s secure storage and keeps them separate for each browser profile. Passwords are never synced.</p>
                </div>
                <Row
                  label="Offer to save and autofill passwords"
                  description={passwordManagerEnabled ? 'Prompts after a sign-in form is submitted; autofills when you focus a password field.' : 'Password saving and autofill are turned off.'}
                  right={<Toggle active={passwordManagerEnabled} onToggle={async () => { try { const enabled = await setPasswordManagerEnabled(!passwordManagerEnabled); setPasswordManagerEnabledState(enabled); setPasswordStatus(enabled ? 'Password saving and autofill are on.' : 'Password saving and autofill are off.'); } catch (error) { setPasswordStatus(error instanceof Error ? error.message : 'Could not update password settings.'); } }} />}
                />
                <div className="flex items-center justify-between gap-3">
                  <div><p className="text-[13px] font-medium" style={{ color: '#e5e1e4' }}>Saved sign-ins</p><p className="text-xs mt-0.5" style={{ color: '#8f899e' }}>{savedPasswords.length} for this profile</p></div>
                  {savedPasswords.length > 0 && <button onClick={async () => { if (!window.confirm('Remove every saved password from this profile?')) return; try { await clearSavedPasswords(); setSavedPasswords([]); setPasswordStatus('Saved passwords cleared for this profile.'); } catch (error) { setPasswordStatus(error instanceof Error ? error.message : 'Could not clear saved passwords.'); } }} className="px-3 py-1.5 rounded-lg text-xs" style={{ color: '#e9a3ad', border: '1px solid #54323c' }}>Clear all</button>}
                </div>
                {savedPasswords.map(item => (
                  <div key={item.id} className="flex items-center gap-3 rounded-xl p-3" style={{ backgroundColor: '#13151a', border: '1px solid #252132' }}>
                    <KeyRound className="w-4 h-4 shrink-0" style={{ color: '#b996ff' }} />
                    <div className="flex-1 min-w-0"><p className="text-sm font-medium text-white truncate">{passwordHost(item.origin)}</p><p className="text-[11px] mt-0.5 truncate" style={{ color: '#8f899e' }}>{item.username || 'No username saved'}</p></div>
                    <button title="Remove saved password" onClick={async () => { try { setSavedPasswords(await removeSavedPassword(item.id)); setPasswordStatus(`Removed the saved sign-in for ${passwordHost(item.origin)}.`); } catch (error) { setPasswordStatus(error instanceof Error ? error.message : 'Could not remove saved password.'); } }} className="p-2 rounded-lg" style={{ color: '#e998a2' }}><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
                {savedPasswords.length === 0 && <p className="rounded-xl p-4 text-xs" style={{ backgroundColor: '#13151a', border: '1px solid #252132', color: '#8f899e' }}>No passwords saved in this profile yet. Sign in to a website and choose “Save password” when Vesper asks.</p>}
                <p className="text-xs min-h-4" style={{ color: '#b996ff' }}>{passwordStatus}</p>
              </div>
            )}

            {activeTab === 'extensions' && (
              <div className="space-y-4 animate-fade-in">
                <div className="rounded-xl p-3" style={{ backgroundColor: 'rgba(139,92,246,.08)', border: '1px solid rgba(139,92,246,.2)' }}>
                  <p className="text-[13px] font-medium" style={{ color: '#e7ddff' }}>Unpacked Chromium extensions</p>
                  <p className="text-xs mt-1 leading-relaxed" style={{ color: '#aaa2b8' }}>Choose an extracted extension folder containing manifest.json. Vesper reloads installed extensions when you reopen the app. Chrome Web Store installation and some Chrome APIs are not supported.</p>
                </div>
                {extensionItems.map(extension => (
                  <div key={extension.id} className="flex items-center gap-3 rounded-xl p-3" style={{ backgroundColor: '#13151a', border: '1px solid #252132' }}>
                    <Puzzle className="w-4 h-4 shrink-0" style={{ color: '#b996ff' }} /><div className="flex-1 min-w-0"><p className="text-sm text-white truncate">{extension.name}</p><p className="text-[11px] mt-0.5" style={{ color: '#8f899e' }}>Version {extension.version}</p></div>
                    {extension.hasPopup && <button title="Open extension" onClick={async () => { const ok = await openBrowserExtension(extension.id); if (!ok) setFeatureStatus('This extension has no popup page.'); }} className="p-2 rounded-lg" style={{ color: '#c9a8ff' }}><ExternalLink className="w-4 h-4" /></button>}
                    <button title="Remove extension" onClick={async () => setExtensionItems(await removeBrowserExtension(extension.id))} className="p-2 rounded-lg" style={{ color: '#e998a2' }}><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
                <button onClick={async () => { try { const folder = await chooseExtensionFolder(); if (folder) { setFeatureStatus('Loading extension…'); const result = await installBrowserExtension(folder); setExtensionItems(result.extensions); if (result.canceled) setFeatureStatus('Installation canceled.'); else { useBrowserStore.getState().tabs.forEach(tab => { if (/^https?:/.test(tab.url)) useBrowserStore.getState().reloadTab(tab.id); }); setFeatureStatus('Extension loaded for this profile. Open pages were reloaded.'); } } } catch (error) { setFeatureStatus(error instanceof Error ? error.message : 'Could not load extension.'); } }} className="px-4 py-2 rounded-lg text-sm" style={{ backgroundColor: '#6d3bd7', color: '#fff' }}>Load unpacked extension</button>
                <p className="text-xs" style={{ color: '#9b94ab' }}>{featureStatus}</p>
              </div>
            )}

            {/* ── ABOUT ── */}
            {activeTab === 'about' && (
              <div className="space-y-5 animate-fade-in">
                <div className="flex items-center gap-4">
                  <img src="./vesper-mark.png" alt="Vesper" className="w-20 h-20 object-contain" />
                  <div>
                    <h3 className="text-[18px] font-bold" style={{ color: '#f1eff5' }}>Vesper Browser</h3>
                    <p className="text-[12px] font-mono mt-0.5" style={{ color: '#9b94ab' }}>Version 0.1.0 — Electron + React</p>
                  </div>
                </div>
                <div className="p-4 rounded-xl" style={{ backgroundColor: 'rgba(139,92,246,0.06)', border: '1px solid rgba(139,92,246,0.2)' }}>
                  <p className="text-[13px] font-semibold mb-1" style={{ color: '#c084fc' }}>Zero AI Guarantee</p>
                  <p className="text-[13px] leading-relaxed" style={{ color: '#9b94ab' }}>
                    No chatbots, prompt bars, LLM telemetry, or AI overhead. Every cycle is dedicated to fast, private browsing.
                  </p>
                </div>
                <div className="space-y-1.5">
                  {[['Engine', 'Electron v33 + Chromium'], ['UI', 'React 19 + TypeScript + Vite'], ['Styling', 'Tailwind CSS v4'], ['State', 'Zustand v5']].map(([k, v]) => (
                    <StatRow key={k} label={k} value={v} color="#e5e1e4" />
                  ))}
                </div>
                <div className="rounded-xl p-4" style={{ backgroundColor: '#13151a', border: '1px solid #252132' }}>
                  <div className="flex items-center gap-2 mb-1"><KeyRound className="w-4 h-4" style={{ color: '#b996ff' }} /><p className="text-[13px] font-medium" style={{ color: '#e5e1e4' }}>Passkeys</p></div>
                  <p className="text-xs leading-relaxed" style={{ color: '#9b94ab' }}>Passkeys are created and stored by your device or passkey provider, such as Windows Hello or a security key. On sites that support passkey autofill, choose the passkey suggestion in the sign-in field. Vesper leaves the website’s WebAuthn flow intact and does not store, export, or sync passkey secrets. Autofill depends on the site and your provider.</p>
                  <div className="mt-3 flex items-center gap-3"><button className="px-3 py-1.5 rounded-lg text-xs" style={{ backgroundColor: '#332449', color: '#e8dcff' }} onClick={async () => setPasskeyStatus((await checkPasskeyAuthenticator(activeTabId)).message)}>Check current site</button><span className="text-xs leading-relaxed" style={{ color: '#aaa2b8' }}>{passkeyStatus}</span></div>
                </div>
                <Row
                  label="App updates"
                  description={
                    updateStatus.state === 'ready' ? `Vesper ${updateStatus.version ?? ''} is ready to install.` :
                    updateStatus.state === 'downloading' ? `Downloading update${updateStatus.percent !== undefined ? ` · ${updateStatus.percent}%` : '…'}` :
                    updateStatus.state === 'available' ? `Vesper ${updateStatus.version ?? ''} is downloading.` :
                    updateStatus.state === 'up-to-date' ? 'You are using the latest stable release.' :
                    updateStatus.state === 'development' ? 'Updates are available in installed release builds.' :
                    updateStatus.state === 'error' ? 'Update check failed. Check your connection and try again.' :
                    'Checks GitHub Releases after launch.'
                  }
                  right={
                    updateStatus.state === 'ready' ? (
                      <button
                        onClick={() => void installDownloadedUpdate()}
                        className="px-3 py-1.5 rounded-md text-[12px]"
                        style={{ backgroundColor: '#6d3bd7', color: '#fff' }}
                      >
                        Restart & install
                      </button>
                    ) : (
                      <button
                        onClick={() => void checkForUpdates().then(status => setUpdateStatus(status))}
                        className="px-3 py-1.5 rounded-md text-[12px]"
                        style={{ backgroundColor: 'color-mix(in srgb, var(--vesper-accent) 10%, #202224)', color: 'var(--vesper-accent)', border: '1px solid color-mix(in srgb, var(--vesper-accent) 25%, transparent)' }}
                      >
                        Check now
                      </button>
                    )
                  }
                />
              </div>
            )}

          </div>
        </div>
      </div>
    </div>
  );
};

// ── Helper components ────────────────────────────────────────────────────────

function passwordHost(origin: string) {
  try { return new URL(origin).hostname; } catch { return origin; }
}

function Settings20() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--vesper-accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>
    </svg>
  );
}

function PermissionControls({
  origin, allowed, onChange, compact = false,
}: {
  origin: string;
  allowed: SitePermission[];
  onChange: (permission: SitePermission, allowed: boolean) => Promise<void>;
  compact?: boolean;
}) {
  const permissions: { id: SitePermission; label: string }[] = [
    { id: 'notifications', label: 'Notifications' },
    { id: 'geolocation', label: 'Location' },
    { id: 'camera', label: 'Camera' },
    { id: 'microphone', label: 'Microphone' },
    { id: 'clipboard-sanitized-write', label: 'Clipboard' },
  ];

  return (
    <div className="rounded-lg p-3" style={{ backgroundColor: '#13151a', border: '1px solid #252132' }}>
      <p className="text-[11px] font-mono truncate mb-2" style={{ color: '#c5c0d4' }}>{origin}</p>
      <div className="flex flex-wrap gap-1.5">
        {permissions.map(permission => {
          const enabled = allowed.includes(permission.id);
          return (
            <button
              key={permission.id}
              onClick={() => void onChange(permission.id, !enabled)}
              className="px-2 py-1 rounded-md text-[10px] transition-colors"
              style={enabled
                ? { backgroundColor: 'rgba(52,211,153,0.12)', color: '#6ee7b7', border: '1px solid rgba(52,211,153,0.35)' }
                : { backgroundColor: '#1b1925', color: '#9b94ab', border: '1px solid #312944' }
              }
              title={`${enabled ? 'Block' : 'Allow'} ${permission.label}${compact ? ` for ${origin}` : ''}`}
            >
              {enabled ? 'Allowed · ' : 'Blocked · '}{permission.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CustomizeRange({ label, value, min, max, suffix, onChange }: { label: string; value: number; min: number; max: number; suffix: string; onChange: (value: number) => void }) {
  return (
    <label className="customize-range-control">
      <span><strong>{label}</strong><small>{value}{suffix}</small></span>
      <input aria-label={label} type="range" min={min} max={max} value={value} onChange={event => onChange(Number(event.target.value))} />
    </label>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: '#6e6880' }}>{children}</p>;
}

function Row({ label, description, right, left }: { label: string; description?: string; right?: React.ReactNode; left?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-3" style={{ borderBottom: '1px solid #1a1725' }}>
      {left}
      <div className="flex-1 min-w-0">
        <p className="text-[14px] font-medium" style={{ color: '#e5e1e4' }}>{label}</p>
        {description && <p className="text-[12px] mt-0.5" style={{ color: '#9b94ab' }}>{description}</p>}
      </div>
      {right}
    </div>
  );
}

function LevelRow({ label, description, tag, active, onSelect }: { label: string; description: string; tag?: string; active: boolean; onSelect: () => void }) {
  return (
    <div
      onClick={onSelect}
      className="flex items-start justify-between py-2.5 px-3 rounded-lg cursor-pointer transition-colors"
      style={active
        ? { backgroundColor: '#1a1628', border: '1px solid rgba(139,92,246,0.3)' }
        : { backgroundColor: 'transparent', border: '1px solid transparent' }
      }
      onMouseEnter={e => { if (!active) (e.currentTarget as HTMLElement).style.backgroundColor = '#16141f'; }}
      onMouseLeave={e => { if (!active) (e.currentTarget as HTMLElement).style.backgroundColor = 'transparent'; }}
    >
      <div className="flex-1">
        <div className="flex items-center gap-2">
          <span className="text-[14px] font-semibold" style={{ color: active ? '#f1eff5' : '#c5c0d4' }}>{label}</span>
          {tag && <span className="text-[10px] px-1.5 py-0.5 rounded font-semibold" style={{ backgroundColor: 'rgba(139,92,246,0.18)', color: 'var(--vesper-accent)' }}>{tag}</span>}
        </div>
        <p className="text-[12px] mt-0.5" style={{ color: '#9b94ab' }}>{description}</p>
      </div>
      {active && <Check className="w-4 h-4 mt-0.5 shrink-0" style={{ color: 'var(--vesper-accent)' }} />}
    </div>
  );
}

function StatRow({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="flex items-center justify-between py-1.5" style={{ borderBottom: '1px solid #15131e' }}>
      <span className="text-[13px]" style={{ color: '#9b94ab' }}>{label}</span>
      <span className="text-[13px] font-semibold font-mono" style={{ color }}>{value}</span>
    </div>
  );
}

function Toggle({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      className="relative shrink-0 transition-colors"
      style={{
        width: 42, height: 24, borderRadius: 12,
        backgroundColor: active ? 'var(--vesper-accent)' : '#27272a',
        boxShadow: active ? '0 0 12px color-mix(in srgb, var(--vesper-accent) 30%, transparent)' : 'none',
        transition: 'background-color 200ms, box-shadow 200ms',
      }}
    >
      <span
        className={`settings-toggle-thumb${active ? ' is-on' : ''}`}
        style={{
          position: 'absolute', top: 3,
          left: active ? 21 : 3,
          width: 18, height: 18, borderRadius: '50%',
          backgroundColor: active ? '#21180e' : 'white',
          transition: 'left 200ms cubic-bezier(0.34,1.56,0.64,1)',
          boxShadow: '0 1px 4px rgba(0,0,0,0.4)',
        }}
      />
    </button>
  );
}

function ChoiceChip({ label, active, onSelect }: { label: string; active: boolean; onSelect: () => void }) {
  return (
    <button
      onClick={onSelect}
      className="px-4 py-2 rounded-lg text-[13px] font-medium transition-colors"
      style={active
        ? { backgroundColor: 'color-mix(in srgb, var(--vesper-accent) 10%, #202224)', color: 'var(--vesper-accent)', border: '1px solid var(--vesper-accent)' }
        : { backgroundColor: 'transparent', color: '#9b94ab', border: '1px solid #252132' }
      }
      onMouseEnter={e => { if (!active) (e.currentTarget as HTMLElement).style.borderColor = '#3b3252'; }}
      onMouseLeave={e => { if (!active) (e.currentTarget as HTMLElement).style.borderColor = '#252132'; }}
    >
      {label}
    </button>
  );
}

function DangerButton({ label, onClick, danger }: { label: string; onClick: () => void | Promise<void>; danger?: boolean }) {
  const [progress, setProgress] = useState(0);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const armed = useRef(false);
  const clearHold = () => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    if (progressTimer.current) clearInterval(progressTimer.current);
    holdTimer.current = null;
    progressTimer.current = null;
    if (!armed.current) setProgress(0);
  };
  const startHold = () => {
    armed.current = false;
    setProgress(0);
    const began = Date.now();
    progressTimer.current = setInterval(() => setProgress(Math.min(100, ((Date.now() - began) / 850) * 100)), 20);
    holdTimer.current = setTimeout(() => {
      if (progressTimer.current) clearInterval(progressTimer.current);
      progressTimer.current = null;
      armed.current = true;
      setProgress(100);
    }, 850);
  };
  const confirm = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0 || armed.current) {
      armed.current = false;
      clearHold();
      void onClick();
    }
  };
  return (
    <button
      onClick={confirm}
      onPointerDown={startHold}
      onPointerUp={clearHold}
      onPointerCancel={clearHold}
      onPointerLeave={clearHold}
      title={`Hold for a moment to ${label.toLowerCase()}`}
      className="hold-confirm-button relative overflow-hidden px-4 py-1.5 rounded-md text-[13px] font-medium transition-colors"
      style={danger
        ? { backgroundColor: 'rgba(239,68,68,0.1)', color: '#fca5a5', border: '1px solid rgba(239,68,68,0.25)' }
        : { backgroundColor: 'color-mix(in srgb, var(--vesper-accent) 10%, #202224)', color: '#c5c0d4', border: '1px solid #252132' }
      }
    >
      <span className="hold-confirm-progress" style={{ width: `${progress}%` }} />
      <span className="relative z-[1]">{progress > 0 && progress < 100 ? 'Keep holding…' : label}</span>
    </button>
  );
}
