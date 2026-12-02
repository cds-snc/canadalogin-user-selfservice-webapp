import {
  GcdsButton,
  GcdsContainer,
  GcdsGrid,
  GcdsHeading,
  GcdsLink,
  GcdsRadios,
  GcdsText,
} from "@gcds-core/components-react";

import AccessibleNotice from "../../../../components/InfoBlocks/AccessibleNotice";
import Loader from "../../../../components/Layout/Loading";
import { useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import ErrorSummaryWithFocus from "../../../../components/ErrorSummaryWithFocus/ErrorSummaryWithFocus";
import {
  AVAILABLE_LANGUAGES,
  manageDashboardLinks,
  PAGES,
} from "../../../../utils/constants";
import { path } from "../../../../utils/routeHelpers";
import { useRelyingPartyInfo } from "../../../../hooks/useRelyingPartyInfo";
import {
  identityDocumentsApi,
  type IdentityDocumentType,
} from "../../api/identityDocumentsApi";
import {
  getDocumentHintKey,
  getDocumentLabelKey,
  SELECTABLE_DOCUMENT_TYPES,
} from "../../data/identityDocuments";
import {
  getIdTypeRequiredMessage,
  getSelectOptionRequiredMessage,
  getValidationSummaryHeading,
} from "./validation/ErrorsDefinition";
import {
  type VerificationProvider,
  useProviderConfig,
} from "../hooks/useProviderConfig";
import type { ApprovedDocumentValue } from "../../data/approvedDocuments";
import { SERVICE_CANADA_CENTRE_DOCUMENTS } from "../service-canada/SelectIdPage";

const ERROR_SUMMARY_ID = "in-person-verification-provider-error-summary";
const ID_RADIOS_ID = "select-id-radios";
const NON_EXPIRED_ID_RADIOS_ID = "non-expired-id-radios";

interface InPersonVerificationProviderPageProps {
  provider: VerificationProvider;
}

export default function InPersonVerificationProviderPage({
  provider,
}: InPersonVerificationProviderPageProps) {
  const { t } = useTranslation("idv");
  const navigate = useNavigate();
  const { language, journeyType } = useParams();
  const currentLanguage =
    language === AVAILABLE_LANGUAGES.fr
      ? AVAILABLE_LANGUAGES.fr
      : AVAILABLE_LANGUAGES.en;

  const config = useProviderConfig(
    provider,
    language ?? "en",
    journeyType ?? "",
  );
  const proveIdentityInPersonPage = path(PAGES.idvProveIdentityInPersonPage, {
    language: language ?? "en",
    journeyType: journeyType ?? "",
  });
  const completeIdentityProofingPage = path(
    PAGES.idvCompleteIdentityProofingPage,
    { language: language ?? "en", journeyType: journeyType ?? "" },
  );
  const helpAndSupportLink =
    language === "fr"
      ? manageDashboardLinks.helpAndSupport.fr
      : manageDashboardLinks.helpAndSupport.en;

  const { relyingPartyName: rpName } = useRelyingPartyInfo();

  const [selectedValue, setSelectedValue] = useState<
    | Exclude<IdentityDocumentType, "noIds">
    | Exclude<ApprovedDocumentValue, "noIds">
    | ""
  >("");
  const [nonExpiredIdAnswer, setNonExpiredIdAnswer] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [summaryFocusTrigger, setSummaryFocusTrigger] = useState(0);

  const isCanadaPost = provider === "canada_post";

  // Canada Post uses IdentityDocumentType from API
  // Service Canada uses ApprovedDocumentValue from enum
  const getIdTypeRadioOptions = () => {
    if (isCanadaPost) {
      return SELECTABLE_DOCUMENT_TYPES.map((documentType) => {
        const hintKey = getDocumentHintKey(documentType);
        return {
          id: `radio-${documentType}`,
          value: documentType,
          label: t(getDocumentLabelKey(documentType)),
          ...(hintKey ? { hint: t(hintKey) } : {}),
          checked: selectedValue === documentType,
        };
      });
    }

    // Service Canada
    return SERVICE_CANADA_CENTRE_DOCUMENTS.map(
      ({ idType, hintKey }: { idType: string; hintKey?: string }) => ({
        id: `radio-${idType}`,
        value: idType,
        label: t(`${config.translationPrefix}.documents.${idType}.label`),
        ...(hintKey ? { hint: t(hintKey) } : {}),
        checked: selectedValue === idType,
      }),
    );
  };

  const nonExpiredIdRadioOptions = [
    {
      id: "radio-non-expired-id-yes",
      value: "yes",
      label: t(`${config.translationPrefix}.yesOption`),
      checked: nonExpiredIdAnswer === "yes",
    },
    {
      id: "radio-non-expired-id-no",
      value: "no",
      label: t(`${config.translationPrefix}.noOption`),
      checked: nonExpiredIdAnswer === "no",
    },
  ];

  const idTypeErrorMessage =
    hasSubmitted && !selectedValue ? getIdTypeRequiredMessage(t) : "";

  const nonExpiredIdError =
    hasSubmitted && !nonExpiredIdAnswer
      ? getSelectOptionRequiredMessage(t)
      : "";

  const onNonExpiredIdChange = (event: CustomEvent<string>) => {
    setNonExpiredIdAnswer((event.target as HTMLInputElement).value);
  };

  const onContinue = async () => {
    setHasSubmitted(true);

    if (!selectedValue || !nonExpiredIdAnswer) {
      setSummaryFocusTrigger((previous) => previous + 1);
      return;
    }

    if (nonExpiredIdAnswer === "no") {
      navigate(completeIdentityProofingPage);
      return;
    }

    if (isCanadaPost) {
      // Canada Post: Fetch document from API
      const documentType = selectedValue as IdentityDocumentType;
      setHasError(false);
      setIsLoading(true);

      try {
        const documents = await identityDocumentsApi.getIdentityDocuments([
          documentType,
        ]);
        const selectedDocument = documents.find(
          (document) => document.key === documentType,
        );

        if (!selectedDocument || selectedDocument.options.length === 0) {
          setHasError(true);
          return;
        }

        const nextPage = selectedDocument.options.every(
          (option) => option.requires_proof,
        )
          ? PAGES.idvCanadaPostProofOfAddressPage
          : PAGES.idvCanadaPostIdDetailsPage;

        navigate(path(nextPage, { language, journeyType }), {
          state: { document: selectedDocument },
        });
      } catch {
        setHasError(true);
      } finally {
        setIsLoading(false);
      }
    } else {
      // Service Canada: Navigate directly with idType
      navigate(config.detailsPage, {
        state: { idType: selectedValue },
      });
    }
  };

  if (isLoading) {
    return <Loader text={t(`${config.translationPrefix}.loading`)} />;
  }

  return (
    <GcdsContainer role="main">
      <form>
        <GcdsGrid columns="1">
          <GcdsHeading tag="h1">
            {t(`${config.translationPrefix}.heading`)}
          </GcdsHeading>

          {nonExpiredIdError || idTypeErrorMessage ? (
            <ErrorSummaryWithFocus
              key={summaryFocusTrigger}
              id={ERROR_SUMMARY_ID}
              errorMessage={getValidationSummaryHeading(t)}
              errorLinks={{
                ...(nonExpiredIdError && {
                  [`#${NON_EXPIRED_ID_RADIOS_ID}`]: nonExpiredIdError,
                }),
                ...(idTypeErrorMessage && {
                  [`#${ID_RADIOS_ID}`]: idTypeErrorMessage,
                }),
              }}
              language={currentLanguage}
            />
          ) : null}

          <GcdsContainer>
            {isCanadaPost ? (
              <>
                <GcdsText>
                  {t(
                    `${config.translationPrefix}.verificationBarcodeInstructions`,
                  )}
                </GcdsText>
                <GcdsText>
                  {t(`${config.translationPrefix}.canadaPostVisitInstruction`)}
                </GcdsText>
                <GcdsText>
                  <Trans
                    ns="idv"
                    i18nKey={`${config.translationPrefix}.returnToServiceInstructions`}
                    values={{
                      rpName:
                        rpName ||
                        t(`${config.translationPrefix}.fallbackRpName`),
                    }}
                    components={{ bold: <strong /> }}
                  />
                </GcdsText>
              </>
            ) : (
              <>
                <GcdsText>{t(`${config.translationPrefix}.intro1`)}</GcdsText>
                <GcdsText>{t(`${config.translationPrefix}.intro2`)}</GcdsText>
                <GcdsText>
                  <Trans
                    ns="idv"
                    i18nKey={`${config.translationPrefix}.intro3`}
                    values={{
                      rpName:
                        rpName ||
                        t(`${config.translationPrefix}.fallbackRpName`),
                    }}
                    components={{ bold: <strong /> }}
                  />
                </GcdsText>
              </>
            )}
            <GcdsText>
              <GcdsLink
                href={helpAndSupportLink}
                external={true}
                style={{ textDecoration: "underline" }}
              >
                {t(`${config.translationPrefix}.learnMoreLink`)}
              </GcdsLink>
            </GcdsText>
          </GcdsContainer>

          <GcdsContainer>
            {hasError ? (
              <AccessibleNotice
                noticeRole="danger"
                noticeTitleTag="h2"
                noticeTitle={t("CanadaPostSelectId.loadErrorTitle")}
                focusOnMount
              >
                <GcdsText>{t("CanadaPostSelectId.loadErrorMessage")}</GcdsText>
              </AccessibleNotice>
            ) : null}
            <GcdsRadios
              id={ID_RADIOS_ID}
              name="select-id"
              legend={t(
                isCanadaPost
                  ? "CanadaPostSelectId.legend"
                  : `${config.translationPrefix}.selectIdLabel`,
              )}
              hint={t(`${config.translationPrefix}.idHint`)}
              lang={currentLanguage}
              options={getIdTypeRadioOptions()}
              value={selectedValue}
              required
              errorMessage={idTypeErrorMessage}
              onGcdsChange={(event: CustomEvent<string>) => {
                setSelectedValue(
                  (event.target as HTMLInputElement).value as
                    | Exclude<IdentityDocumentType, "noIds">
                    | Exclude<ApprovedDocumentValue, "noIds">
                    | "",
                );
              }}
            />
            <GcdsText>
              <GcdsLink
                href={completeIdentityProofingPage}
                onGcdsClick={(event: Event) => {
                  event.preventDefault();
                  navigate(completeIdentityProofingPage);
                }}
              >
                {t(
                  isCanadaPost
                    ? "CanadaPostSelectId.noIds"
                    : "ApprovedDocuments.noIds",
                )}
              </GcdsLink>
            </GcdsText>
            <GcdsRadios
              id={NON_EXPIRED_ID_RADIOS_ID}
              name="non-expired-id"
              legend={t(`${config.translationPrefix}.nonExpiredIdTitle`)}
              hint={t(`${config.translationPrefix}.nonExpiredIdHint`)}
              options={nonExpiredIdRadioOptions}
              required
              errorMessage={nonExpiredIdError}
              value={nonExpiredIdAnswer}
              onGcdsChange={onNonExpiredIdChange}
            />
          </GcdsContainer>

          <GcdsGrid
            columns="1"
            columnsDesktop="max-content max-content"
            gap="200"
          >
            <GcdsButton
              type="button"
              onGcdsClick={(event: Event) => {
                event.preventDefault();
                void onContinue();
              }}
            >
              {t(`${config.translationPrefix}.continueButton`)}
            </GcdsButton>
            <GcdsButton
              type="button"
              buttonRole="secondary"
              onGcdsClick={(event: Event) => {
                event.preventDefault();
                navigate(proveIdentityInPersonPage);
              }}
            >
              {t(`${config.translationPrefix}.differentMethodButton`)}
            </GcdsButton>
          </GcdsGrid>
        </GcdsGrid>
      </form>
    </GcdsContainer>
  );
}
