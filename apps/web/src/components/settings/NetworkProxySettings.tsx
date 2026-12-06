import {
  type ActiveNetworkProxy,
  DEFAULT_NETWORK_PROXY_NO_PROXY,
  type NetworkProxyMode,
  type NetworkProxySettings,
} from "@t3tools/contracts";
import { msg, useGT, useMessages } from "gt-react";
import { useState } from "react";

import { normalizeProxyUrl } from "./NetworkProxySettings.logic";

import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { SettingResetButton, SettingsRow, SettingsSection } from "./settingsLayout";
import { useSettingsScope } from "./SettingsScopeContext";
import { type SettingsSearchItemId, useSearchableSetting } from "./settingsSearch";
import {
  useScopedSettings,
  useScopedSettingsMixed,
  useUpdateScopedSettings,
} from "./useScopedSettings";

const PROXY_MODES: ReadonlyArray<NetworkProxyMode> = ["system", "custom", "off"];
const PROXY_MODE_LABELS: Record<NetworkProxyMode, string> = {
  system: msg("System"),
  custom: msg("Custom"),
  off: msg("Off"),
};
const PROXY_MODE_DESCRIPTIONS: Record<NetworkProxyMode, string> = {
  system: msg(
    "Use the proxy from your shell. On macOS, fall back to the system proxy in System Settings.",
  ),
  custom: msg("Use the proxy you enter below."),
  off: msg("Connect directly, even when a shell or system proxy is set."),
};

type ProxyField = Exclude<keyof NetworkProxySettings, "mode">;
type UrlField = Exclude<ProxyField, "noProxy">;
const URL_FIELDS: ReadonlyArray<UrlField> = ["httpProxy", "httpsProxy", "socksProxy"];
const sameProxy = (a: NetworkProxySettings, b: NetworkProxySettings) =>
  a.mode === b.mode &&
  (a.mode !== "custom" ||
    (a.httpProxy === b.httpProxy &&
      a.httpsProxy === b.httpsProxy &&
      a.socksProxy === b.socksProxy &&
      a.noProxy === b.noProxy));

function ProxyFieldRow({
  searchId,
  field,
  label,
  description,
  placeholder,
  defaultScheme,
  defaultValue = "",
}: {
  readonly searchId: SettingsSearchItemId;
  readonly field: ProxyField;
  readonly label: string;
  readonly description: string;
  readonly placeholder: string;
  readonly defaultScheme?: string;
  readonly defaultValue?: string;
}) {
  const setting = useSearchableSetting();
  const gt = useGT();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const [invalid, setInvalid] = useState(false);
  const value = settings.networkProxy[field];
  return (
    <SettingsRow
      serverScoped
      settingKeys={["networkProxy"]}
      {...setting(searchId)}
      description={description}
      status={
        invalid ? (
          <span className="text-destructive">
            {gt`Enter a proxy address such as 127.0.0.1:7890 or socks5h://127.0.0.1:1080.`}
          </span>
        ) : undefined
      }
      resetAction={
        value !== defaultValue ? (
          <SettingResetButton
            ariaLabel={gt`Reset ${{ label }} to default`}
            onClick={() => {
              setInvalid(false);
              updateSettings({ networkProxy: { [field]: defaultValue } });
            }}
          />
        ) : null
      }
      control={
        <Input
          key={value}
          aria-label={label}
          aria-invalid={invalid || undefined}
          autoCapitalize="none"
          spellCheck={false}
          className="w-full sm:w-64"
          placeholder={placeholder}
          defaultValue={value}
          onBlur={(event) => {
            const next =
              defaultScheme === undefined
                ? event.target.value.trim()
                : normalizeProxyUrl(event.target.value, defaultScheme);
            setInvalid(next === null);
            if (next === null) return;
            event.target.value = next;
            if (next !== value) updateSettings({ networkProxy: { [field]: next } });
          }}
        />
      }
    />
  );
}

function ActiveProxyStatus({
  active,
  saved,
}: {
  readonly active: ActiveNetworkProxy;
  readonly saved: NetworkProxySettings;
}) {
  const gt = useGT();
  const address = active.httpsProxy ?? active.httpProxy ?? active.socksProxy;
  const now =
    address === undefined
      ? gt`Agents now connect directly.`
      : active.source === "system"
        ? gt`Agents now use ${{ address }} from the macOS system proxy.`
        : active.source === "shell"
          ? gt`Agents now use ${{ address }} from your shell.`
          : gt`Agents now use ${{ address }}.`;
  return (
    <span className="flex flex-col gap-0.5">
      <span>{now}</span>
      {sameProxy(active.applied, saved) ? null : (
        <span className="text-warning-foreground">
          {gt`Saved. Quit and reopen T3 Code to apply it to agents.`}
        </span>
      )}
    </span>
  );
}

export function NetworkProxySection() {
  const setting = useSearchableSetting();
  const { scope, connectedEnvironments } = useSettingsScope();
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const mixed = useScopedSettingsMixed(["networkProxy"]);
  const gt = useGT();
  const m = useMessages();
  if (
    scope.kind === "project" ||
    scope.kind === "checkout" ||
    connectedEnvironments.length === 0 ||
    connectedEnvironments.some(
      (environment) => environment.serverConfig?.environment.capabilities.networkProxy !== true,
    )
  )
    return null;
  const proxy = settings.networkProxy;
  const active =
    connectedEnvironments.length === 1
      ? connectedEnvironments[0]?.serverConfig?.environment.activeNetworkProxy
      : undefined;
  const detected = active?.httpsProxy ?? active?.httpProxy;
  const selectMode = (mode: NetworkProxyMode) => {
    const empty = URL_FIELDS.every((field) => proxy[field] === "");
    // Start Custom from what agents use now, unless a password was hidden from it.
    const prefill =
      mode === "custom" && empty && active !== undefined
        ? Object.fromEntries(
            URL_FIELDS.flatMap((field) => {
              const value = active[field];
              return value && !value.includes("***") ? [[field, value]] : [];
            }),
          )
        : {};
    updateSettings({ networkProxy: { mode, ...prefill } });
  };
  return (
    <SettingsSection id="network" title={gt`Network`}>
      <SettingsRow
        serverScoped
        settingKeys={["networkProxy"]}
        {...setting("network-proxy")}
        description={
          mixed
            ? gt`The selected machines use different proxy settings.`
            : m(PROXY_MODE_DESCRIPTIONS[proxy.mode])
        }
        status={
          !mixed && active !== undefined ? (
            <ActiveProxyStatus active={active} saved={proxy} />
          ) : undefined
        }
        resetAction={
          !mixed && proxy.mode !== "system" ? (
            <SettingResetButton
              ariaLabel={gt`Reset proxy to default`}
              onClick={() => updateSettings({ networkProxy: { mode: "system" } })}
            />
          ) : null
        }
        control={
          <Select
            value={mixed ? null : proxy.mode}
            onValueChange={(next) => {
              if (next !== null) selectMode(next);
            }}
          >
            <SelectTrigger size="sm" className="w-full sm:w-40" aria-label={gt`Proxy`}>
              <SelectValue>
                {(value: NetworkProxyMode | null) =>
                  value === null ? gt`Mixed` : m(PROXY_MODE_LABELS[value])
                }
              </SelectValue>
            </SelectTrigger>
            <SelectPopup align="end" alignItemWithTrigger={false}>
              {PROXY_MODES.map((value) => (
                <SelectItem key={value} hideIndicator value={value}>
                  {m(PROXY_MODE_LABELS[value])}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        }
      />
      {!mixed && proxy.mode === "custom" ? (
        <>
          <ProxyFieldRow
            searchId="network-proxy-https"
            field="httpsProxy"
            label={gt`HTTPS proxy`}
            description={gt`Claude, Codex and most agents use this one.`}
            placeholder={detected ?? "127.0.0.1:7890"}
            defaultScheme="http"
          />
          <ProxyFieldRow
            searchId="network-proxy-http"
            field="httpProxy"
            label={gt`HTTP proxy`}
            description={gt`For plain HTTP. Also used for HTTPS when that field is empty.`}
            placeholder={detected ?? "127.0.0.1:7890"}
            defaultScheme="http"
          />
          <ProxyFieldRow
            searchId="network-proxy-socks"
            field="socksProxy"
            label={gt`SOCKS proxy`}
            description={gt`Optional. For tools that support SOCKS.`}
            placeholder={active?.socksProxy ?? "socks5h://127.0.0.1:1080"}
            defaultScheme="socks5h"
          />
          <ProxyFieldRow
            searchId="network-proxy-bypass"
            field="noProxy"
            label={gt`Bypass proxy for`}
            description={gt`Hosts that connect directly, separated by commas.`}
            placeholder={DEFAULT_NETWORK_PROXY_NO_PROXY}
            defaultValue={DEFAULT_NETWORK_PROXY_NO_PROXY}
          />
        </>
      ) : null}
    </SettingsSection>
  );
}
