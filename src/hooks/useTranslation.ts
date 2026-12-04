import { useAppStore } from "../stores/appStore";
import type { TranslationKey } from "../i18n";
import { t } from "../i18n";

export function useTranslation() {
  const language = useAppStore((s) => s.settings.uiLanguage);
  return {
    t: (key: TranslationKey) => t(language, key),
    language,
  };
}
