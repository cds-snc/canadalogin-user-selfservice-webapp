import type { FormEventHandler } from "react";
import { useParams } from "react-router";
import {
  GcdsButton,
  GcdsContainer,
  GcdsGrid,
  GcdsHeading,
  GcdsInput,
  GcdsText,
} from "@gcds-core/components-react";

import { useTranslation } from "react-i18next";
import { ServicesWithAccessInfoSectionInformation } from "../../../utils/constants";
import SubmitButton from "../../../components/Layout/SubmitButton";
import ServicesWithAccessInfoSection from "../../../components/InfoBlocks/ServicesWithAccessInfoSection";
import type {
  EditableProfileNameField,
  ProfileNameEditProps,
} from "../../../types/profileName";

type NameInputTarget = EventTarget & {
  name?: string;
  value?: string;
  shadowRoot?: ShadowRoot | null;
};

function isEditableProfileNameField(
  value?: string,
): value is EditableProfileNameField {
  return value === "givenName" || value === "familyName";
}

function capitalizeFirstLetter(value: string): string {
  if (!value) {
    return value;
  }

  return value
    .split(/([\s'-])/)
    .map((part) => {
      if (/^[\s'-]$/.test(part) || part.length === 0) {
        return part;
      }

      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join("");
}

function filterNameInput(value: string): string {
  const validCharRegex =
    /[a-zA-ZÀ-ÿĀ-žА-я\u0100-\u017F\u0180-\u024F\u1E00-\u1EFF\s'-]/g;
  const filtered = value.match(validCharRegex)?.join("") || "";
  return capitalizeFirstLetter(filtered);
}

function syncInputValue(target: NameInputTarget | null, value: string) {
  const activeElement = target?.shadowRoot?.activeElement;
  if (activeElement instanceof HTMLInputElement) {
    activeElement.value = value;
    return;
  }

  if (target && "value" in target) {
    target.value = value;
  }
}

export default function ProfileUpdateName({
  nameFormData,
  onNameFormChange,
  onNext,
  onCancel,
  givenNameErrorMessage,
  familyNameErrorMessage,
  setErrorCode,
  isMainLandmark = true,
}: ProfileNameEditProps) {
  const { language = "en" } = useParams<{ language: string }>();
  const routeLanguage = language === "fr" ? "fr" : "en";
  const { t } = useTranslation("profile");

  const applyNameInput = (
    field: EditableProfileNameField,
    value: string,
    target?: NameInputTarget | null,
  ) => {
    const filteredValue = filterNameInput(value);
    syncInputValue(target ?? null, filteredValue);
    onNameFormChange(field, filteredValue);
    setErrorCode?.("");
  };

  const handleInputTarget = (target: NameInputTarget | null) => {
    if (!target || !isEditableProfileNameField(target.name)) {
      return;
    }

    applyNameInput(target.name, target.value ?? "", target);
  };

  const handleGcdsInput =
    (field: EditableProfileNameField) => (event: CustomEvent<string>) => {
      const target = event.target as NameInputTarget | null;
      applyNameInput(field, event.detail ?? "", target);
    };

  const onSubmitHandler: FormEventHandler<HTMLFormElement> = async (event) => {
    event.preventDefault();
    await onNext();
  };

  const onSubmitClick = (event: CustomEvent<string | void>) => {
    event.preventDefault();
    void onNext();
  };

  return (
    <GcdsContainer role={isMainLandmark ? "main" : undefined}>
      <GcdsHeading tag="h1" tabIndex={-1}>
        {t("ProfileUpdateName.title")}
      </GcdsHeading>

      <GcdsText>
        {t("ProfileUpdateName.updateNotice")}{" "}
        <strong>{t("ProfileUpdateName.everyService")}</strong>
      </GcdsText>

      <ServicesWithAccessInfoSection
        currentLang={routeLanguage}
        information={ServicesWithAccessInfoSectionInformation.NAME}
      />
      <form onSubmit={onSubmitHandler}>
        <GcdsContainer style={{ marginTop: "1.5rem" }}>
          <GcdsInput
            id="givenName"
            inputId="givenName"
            label={t("ProfileUpdateName.firstName")}
            name="givenName"
            type="text"
            validateOn="other"
            data-testid="givenName"
            lang={routeLanguage}
            value={nameFormData.givenName}
            errorMessage={givenNameErrorMessage}
            onInput={(event) => {
              handleInputTarget(event.target as NameInputTarget | null);
            }}
            onGcdsInput={handleGcdsInput("givenName")}
          />
          <GcdsInput
            id="familyName"
            inputId="familyName"
            label={t("ProfileUpdateName.lastName")}
            name="familyName"
            type="text"
            validateOn="other"
            data-testid="familyName"
            lang={routeLanguage}
            required
            aria-required
            value={nameFormData.familyName}
            errorMessage={familyNameErrorMessage}
            onInput={(event) => {
              handleInputTarget(event.target as NameInputTarget | null);
            }}
            onGcdsInput={handleGcdsInput("familyName")}
          />
        </GcdsContainer>
      </form>

      <GcdsGrid columns="max-content max-content" gap="200">
        <SubmitButton
          currentLang={routeLanguage}
          disabled={false}
          onGcdsClick={onSubmitClick}
        />
        <GcdsButton
          buttonRole="secondary"
          onGcdsClick={(event: Event) => {
            event.preventDefault();
            void onCancel();
          }}
        >
          {t("ProfileUpdateName.cancel")}
        </GcdsButton>
      </GcdsGrid>
    </GcdsContainer>
  );
}
