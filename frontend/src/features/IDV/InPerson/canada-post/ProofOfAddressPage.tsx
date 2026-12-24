import {
  GcdsButton,
  GcdsContainer,
  GcdsGrid,
  GcdsHeading,
  GcdsSelect,
  GcdsText,
} from "@gcds-core/components-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router";

import AccessibleNotice from "../../../../components/InfoBlocks/AccessibleNotice";
import {
  identityDocumentsApi,
  type ProofOfResidenceCredential,
} from "../../api/identityDocumentsApi";
import Loader from "../../../../components/Layout/Loading";
import { PAGES } from "../../../../utils/constants";
import { path } from "../../../../utils/routeHelpers";
import type { InPersonVerificationProviderIdDetailsLocationState } from "../shared/InPersonVerificationProviderDetailsPage";

const NONE_OF_THESE_VALUE = "noneOfThese";

export default function ProofOfAddressPage() {
  const { t } = useTranslation("idv");
  const { t: tCommon } = useTranslation("common");
  const navigate = useNavigate();
  const location = useLocation();
  const { language, journeyType } = useParams();
  const locationState =
    location.state as InPersonVerificationProviderIdDetailsLocationState | null;
  const selectedDocument = locationState?.document;
  const formData = locationState?.formData;
  const [selectedProof, setSelectedProof] = useState("");
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const currentLanguage = language === "fr" ? "fr" : "en";
  const [credentials, setCredentials] = useState<ProofOfResidenceCredential[]>(
    [],
  );
  const [hasLoadError, setHasLoadError] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    identityDocumentsApi
      .getProofOfResidenceCredentials()
      .then((result) => {
        if (!cancelled) {
          setCredentials(result);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setHasLoadError(true);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (isLoading) {
    return <Loader text={tCommon("Status.loading")} />;
  }

  return (
    <GcdsContainer role="main">
      <GcdsGrid columns="1" gap="450">
        <GcdsContainer>
          <GcdsHeading tag="h1">
            {t("CanadaPostProofOfAddress.heading")}
          </GcdsHeading>
          <GcdsText>{t("CanadaPostProofOfAddress.intro")}</GcdsText>
          {hasLoadError ? (
            <AccessibleNotice
              noticeRole="danger"
              noticeTitleTag="h2"
              noticeTitle={t("CanadaPostSelectId.loadErrorTitle")}
              focusOnMount
            >
              <GcdsText>{t("CanadaPostSelectId.loadErrorMessage")}</GcdsText>
            </AccessibleNotice>
          ) : null}
          <GcdsSelect
            id="proof-of-address-select"
            selectId="proof-of-address-select"
            name="proof-of-address"
            label={t("CanadaPostProofOfAddress.selectLabel")}
            hint={t("CanadaPostProofOfAddress.selectHint")}
            lang={currentLanguage}
            value={selectedProof}
            defaultValue={t("CanadaPostProofOfAddress.selectDefaultValue")}
            required
            disabled={hasLoadError}
            errorMessage={
              hasSubmitted && !selectedProof
                ? t("CanadaPostProofOfAddress.selectError")
                : ""
            }
            onGcdsChange={(event: CustomEvent) => {
              const target = event.target as HTMLSelectElement | null;
              setSelectedProof(target?.value ?? "");
            }}
          >
            {credentials.map((credential) => (
              <option key={credential.code} value={credential.code}>
                {(currentLanguage === "fr" && credential.name_fr) ||
                  credential.name_en}
              </option>
            ))}
            {!hasLoadError ? (
              <option value={NONE_OF_THESE_VALUE}>
                {t("CanadaPostProofOfAddress.options.noneOfThese")}
              </option>
            ) : null}
          </GcdsSelect>

          <GcdsGrid
            columns="1"
            columnsDesktop="max-content max-content"
            gap="200"
          >
            <GcdsButton
              type="button"
              disabled={hasLoadError}
              onGcdsClick={(event: Event) => {
                event.preventDefault();
                setHasSubmitted(true);
                if (hasLoadError || !selectedProof) {
                  return;
                }

                if (selectedDocument) {
                  navigate(
                    path(PAGES.idvCanadaPostIdDetailsPage, {
                      language,
                      journeyType,
                    }),
                    {
                      state: {
                        document: selectedDocument,
                        formData,
                        proofOfAddressAcknowledged: true,
                        proofOfAddress: selectedProof,
                      },
                    },
                  );
                }
              }}
            >
              {tCommon("Button.continue")}
            </GcdsButton>
            <GcdsButton
              type="button"
              buttonRole="secondary"
              onGcdsClick={(event: Event) => {
                event.preventDefault();
                navigate(-1);
              }}
            >
              {tCommon("Button.back")}
            </GcdsButton>
          </GcdsGrid>
        </GcdsContainer>
      </GcdsGrid>
    </GcdsContainer>
  );
}
