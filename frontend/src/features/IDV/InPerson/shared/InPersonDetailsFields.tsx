import {
  GcdsDateInput,
  GcdsHeading,
  GcdsInput,
  GcdsText,
} from "@gcds-core/components-react";

import type { ReactNode } from "react";
import { FORM_FIELD_STYLES } from "./types";
import type { SharedDateOfBirthErrorCode } from "./validation/ErrorsDefinition";

export interface InPersonDetailsFieldsProps {
  currentLanguage: "en" | "fr";
  t: (key: string) => string;
  formData: any;
  fieldError: (field: string) => string;
  updateField: (field: string) => (event: any) => void;
  dobMessages: Record<SharedDateOfBirthErrorCode, { inline: string }>;
  hasSubmitted: boolean;
  errorCodes: Record<string, any>;
  addressHeading?: string;
  addressDescription?: string;
  idHasAddress?: boolean;
  provinceField?: ReactNode;
  showAddressFields?: boolean;
  isCanadaPost?: boolean;
}

export default function InPersonDetailsFields({
  currentLanguage,
  t,
  formData,
  fieldError,
  updateField,
  dobMessages,
  hasSubmitted,
  errorCodes,
  addressHeading = "InPersonDetailsConfig.addressHeading",
  addressDescription = "InPersonDetailsConfig.addressDescription",
  idHasAddress = false,
  provinceField,
  showAddressFields = true,
  isCanadaPost = false,
}: InPersonDetailsFieldsProps) {
  return (
    <>
      <GcdsInput
        id="first-name-input"
        inputId="first-name-input"
        name="first-name-input"
        lang={currentLanguage}
        label={t("InPersonDetailsConfig.firstNameLabel")}
        hint={t("InPersonDetailsConfig.firstNameHint")}
        value={formData.firstName}
        required
        errorMessage={fieldError("firstName")}
        onGcdsChange={updateField("firstName")}
      />

      <GcdsInput
        id="last-name-input"
        inputId="last-name-input"
        name="last-name-input"
        lang={currentLanguage}
        label={t("InPersonDetailsConfig.lastNameLabel")}
        hint={t("InPersonDetailsConfig.lastNameHint")}
        value={formData.lastName}
        required
        errorMessage={fieldError("lastName")}
        onGcdsChange={updateField("lastName")}
      />

      <GcdsDateInput
        id="date-of-birth-input"
        style={FORM_FIELD_STYLES.dateInputNoTrailingSpace}
        name="date-of-birth-input"
        legend={t("InPersonDetailsConfig.dateOfBirthLabel")}
        hint={t("InPersonDetailsConfig.dateOfBirthHint")}
        format="full"
        lang={currentLanguage}
        value={formData.dateOfBirth}
        required
        // Day and month are optional, so skip GCDS's built-in all-parts-required
        // validation and rely on getDateOfBirthValidationError instead.
        validateOn="other"
        errorMessage={
          hasSubmitted && errorCodes.dateOfBirth
            ? dobMessages[errorCodes.dateOfBirth as SharedDateOfBirthErrorCode]
                .inline
            : ""
        }
        onGcdsChange={updateField("dateOfBirth")}
      />

      {showAddressFields && (
        <>
          <GcdsHeading
            tag="h3"
            marginBottom="200"
            style={{ marginBlockStart: "1rem" }}
          >
            {t(addressHeading)}
          </GcdsHeading>
          <GcdsText marginBottom="500">
            {idHasAddress
              ? t(`${addressDescription}WithAddress`)
              : t(addressDescription)}
          </GcdsText>

          <GcdsInput
            id="address-input"
            style={FORM_FIELD_STYLES.addressFieldSpacing}
            inputId="address-input"
            name="address-input"
            lang={currentLanguage}
            label={t("InPersonDetailsConfig.addressLabel")}
            hint={t("InPersonDetailsConfig.addressHint")}
            value={formData.address}
            required={isCanadaPost || !idHasAddress}
            errorMessage={fieldError("address")}
            onGcdsChange={updateField("address")}
          />

          <GcdsInput
            id="city-town-input"
            style={FORM_FIELD_STYLES.addressFieldSpacing}
            inputId="city-town-input"
            name="city-town-input"
            lang={currentLanguage}
            label={t("InPersonDetailsConfig.cityTownLabel")}
            value={formData.cityTown}
            required={isCanadaPost}
            errorMessage={fieldError("cityTown")}
            onGcdsChange={updateField("cityTown")}
          />

          {provinceField}

          <GcdsInput
            id="postal-code-input"
            style={FORM_FIELD_STYLES.addressFieldSpacing}
            inputId="postal-code-input"
            name="postal-code-input"
            lang={currentLanguage}
            label={t("InPersonDetailsConfig.postalCodeLabel")}
            hint={t("InPersonDetailsConfig.postalCodeHint")}
            value={formData.postalCode}
            autocomplete="postal-code"
            required={isCanadaPost}
            errorMessage={fieldError("postalCode")}
            onGcdsChange={updateField("postalCode")}
          />
        </>
      )}
    </>
  );
}
