import {
  SearchableSelect,
  SettingsBadge,
  SettingsCard,
  SettingsCardBody,
  SettingsCardHeader,
  SettingsCardRow,
} from "@rin/ui";
import * as Switch from "@radix-ui/react-switch";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import ReactLoading from "react-loading";
import { Button } from "../components/button";
import { ItemTitle } from "./settings-items";
import {
  clearModelCache,
  getModelCacheStats,
} from "../translation/cache";
import {
  TranslationError,
  translateArticle,
  type TranslationProgress,
} from "../translation/engine";
import { detectLanguage } from "../translation/detect";

type TranslationSettingsValue = {
  enabled: boolean;
  modelBaseUrl: string;
  autoTranslate: boolean;
};

const TRANSLATION_LANGUAGE_PRESETS = [
  { value: "ja", label: "日本語" },
  { value: "en", label: "English" },
  { value: "zh-TW", label: "繁體中文" },
  { value: "de", label: "Deutsch" },
  { value: "ru", label: "Русский" },
] as const;

const inputClassName =
  "w-full rounded-xl border border-black/10 bg-w px-4 py-3 text-sm t-primary outline-none transition-colors placeholder:text-neutral-400 focus:border-black/20 focus:ring-2 focus:ring-theme/10 dark:border-white/10 dark:placeholder:text-neutral-500 dark:focus:border-white/20";

export function TranslationSettings({
  value,
  onChange,
}: {
  value: TranslationSettingsValue;
  onChange: (updates: Partial<TranslationSettingsValue>) => void;
}) {
  const { t } = useTranslation();
  const [testStatus, setTestStatus] = useState<"idle" | "running" | "success" | "error">("idle");
  const [testProgress, setTestProgress] = useState<TranslationProgress | null>(null);
  const [testOutput, setTestOutput] = useState("");
  const [testError, setTestError] = useState("");
  const [testLanguage, setTestLanguage] = useState("en");
  const [testPrompt, setTestPrompt] = useState("");
  const [cacheStats, setCacheStats] = useState<{ files: number; bytes: number } | null>(null);
  const [clearingCache, setClearingCache] = useState(false);

  const cacheLabel = useMemo(() => {
    if (!cacheStats) return t("settings.translation.cache.unknown");
    const size = cacheStats.bytes > 0 ? `${(cacheStats.bytes / 1024 / 1024).toFixed(1)} MB` : "0 MB";
    return t("settings.translation.cache.size", { size, files: cacheStats.files });
  }, [cacheStats, t]);

  const refreshCacheStats = async () => {
    const stats = await getModelCacheStats();
    setCacheStats(stats);
  };

  useEffect(() => {
    void refreshCacheStats();
  }, []);

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      await clearModelCache();
      await refreshCacheStats();
    } finally {
      setClearingCache(false);
    }
  };

  const handleTest = async () => {
    const sample = testPrompt.trim() || "今天辛苦了！";
    const source = detectLanguage(sample) ?? undefined;

    setTestStatus("running");
    setTestProgress(null);
    setTestOutput("");
    setTestError("");

    try {
      const result = await translateArticle({
        title: null,
        content: sample,
        target: testLanguage,
        source,
        baseUrl: value.modelBaseUrl,
        onProgress: setTestProgress,
      });

      setTestOutput(result.content);
      setTestStatus("success");
      void refreshCacheStats();
    } catch (error) {
      const message =
        error instanceof TranslationError
          ? error.code === "unsupported-pair"
            ? t("settings.translation.test.unsupported")
            : error.message
          : error instanceof Error
            ? error.message
            : String(error);
      setTestError(message);
      setTestStatus("error");
    }
  };

  const testProgressLabel =
    testProgress?.phase === "download"
      ? t("settings.translation.test.downloading", {
          pair: testProgress.pair,
          percent:
            testProgress.total > 0
              ? Math.round((testProgress.loaded / testProgress.total) * 100)
              : 0,
        })
      : testProgress?.phase === "translate"
        ? t("settings.translation.test.translating", {
            done: testProgress.done,
            total: testProgress.total,
          })
        : null;

  return (
    <>
      <ItemTitle title={t("settings.translation.title")} />
      <SettingsCard>
        <SettingsCardRow
          header={
            <SettingsCardHeader
              title={t("settings.translation.enable.title")}
              description={t("settings.translation.enable.desc")}
              badge={<SettingsBadge tone="success">{t("settings.translation.engine_badge")}</SettingsBadge>}
            />
          }
          action={
            <Switch.Root
              className="SwitchRoot"
              checked={value.enabled}
              onCheckedChange={(checked) => {
                onChange({ enabled: checked });
              }}
            >
              <Switch.Thumb className="SwitchThumb" />
            </Switch.Root>
          }
        />
        <SettingsCardBody>
          <p className="text-sm t-secondary">{t("settings.translation.engine.desc")}</p>
        </SettingsCardBody>
      </SettingsCard>

      {value.enabled && (
        <>
          <SettingsCard>
            <SettingsCardRow
              header={
                <SettingsCardHeader
                  title={t("settings.translation.model_source.title")}
                  description={t("settings.translation.model_source.desc")}
                />
              }
              action={null}
            />
            <SettingsCardBody>
              <input
                type="text"
                value={value.modelBaseUrl}
                onChange={(event) => {
                  onChange({ modelBaseUrl: event.target.value });
                }}
                placeholder={t("settings.translation.model_source.placeholder")}
                spellCheck={false}
                className={inputClassName}
              />
              <p className="mt-2 text-xs t-secondary">{t("settings.translation.model_source.hint")}</p>
            </SettingsCardBody>
          </SettingsCard>

          <SettingsCard>
            <SettingsCardRow
              header={
                <SettingsCardHeader
                  title={t("settings.translation.auto.title")}
                  description={t("settings.translation.auto.desc")}
                />
              }
              action={
                <Switch.Root
                  className="SwitchRoot"
                  checked={value.autoTranslate}
                  onCheckedChange={(checked) => {
                    onChange({ autoTranslate: checked });
                  }}
                >
                  <Switch.Thumb className="SwitchThumb" />
                </Switch.Root>
              }
            />
          </SettingsCard>

          <SettingsCard>
            <SettingsCardRow
              header={
                <SettingsCardHeader
                  title={t("settings.translation.cache.title")}
                  description={cacheLabel}
                />
              }
              action={
                <Button
                  title={t("settings.translation.cache.clear")}
                  onClick={handleClearCache}
                  disabled={clearingCache}
                  secondary
                />
              }
            />
            <SettingsCardBody>
              <p className="text-xs t-secondary">{t("settings.translation.cache.hint")}</p>
            </SettingsCardBody>
          </SettingsCard>

          <SettingsCard
            tone={testStatus === "error" ? "danger" : testStatus === "success" ? "success" : "default"}
          >
            <SettingsCardRow
              header={
                <SettingsCardHeader
                  title={t("settings.translation.test.title")}
                  description={t("settings.translation.test.desc")}
                />
              }
              action={
                <>
                  {testStatus === "running" && (
                    <ReactLoading width="1em" height="1em" type="spin" color="#FC466B" />
                  )}
                  <Button
                    title={t("settings.translation.test.button")}
                    onClick={handleTest}
                    disabled={testStatus === "running"}
                  />
                </>
              }
            />
            <SettingsCardBody>
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-2">
                  <p className="text-sm font-medium t-primary">{t("settings.translation.test.language")}</p>
                  <SearchableSelect
                    value={testLanguage}
                    onChange={setTestLanguage}
                    options={TRANSLATION_LANGUAGE_PRESETS.map((preset) => ({
                      label: preset.label,
                      value: preset.value,
                    }))}
                    placeholder={t("settings.translation.test.language")}
                    searchable={false}
                  />
                </div>
                <div className="space-y-2">
                  <p className="text-sm font-medium t-primary">{t("settings.translation.test.prompt")}</p>
                  <input
                    type="text"
                    value={testPrompt}
                    onChange={(event) => {
                      setTestPrompt(event.target.value);
                    }}
                    placeholder={t("settings.translation.test.prompt_placeholder")}
                    className={inputClassName}
                  />
                </div>
              </div>
              {testStatus === "running" && (
                <p className="mt-3 text-xs t-secondary">{testProgressLabel ?? t("settings.translation.test.preparing")}</p>
              )}
            </SettingsCardBody>
            {testStatus === "success" && (
              <SettingsCardBody>
                <p className="text-sm font-semibold text-green-700 dark:text-green-300">
                  {t("settings.translation.test.success")}
                </p>
                <p className="mt-1 text-sm text-green-700/90 dark:text-green-300/90 [overflow-wrap:anywhere]">
                  {testOutput}
                </p>
              </SettingsCardBody>
            )}
            {testStatus === "error" && (
              <SettingsCardBody>
                <p className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                  {t("settings.translation.test.failed")}
                </p>
                <p className="mt-1 text-xs font-medium text-red-700 dark:text-red-300 [overflow-wrap:anywhere]">
                  {testError}
                </p>
              </SettingsCardBody>
            )}
          </SettingsCard>
        </>
      )}
    </>
  );
}
