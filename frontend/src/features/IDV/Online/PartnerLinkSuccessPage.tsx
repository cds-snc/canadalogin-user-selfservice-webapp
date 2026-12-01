import {
  GcdsButton,
  GcdsContainer,
  GcdsGrid,
  GcdsHeading,
  GcdsText,
} from "@gcds-core/components-react";

import AccessibleNotice from "../../../components/InfoBlocks/AccessibleNotice";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import {
  AVAILABLE_LANGUAGES,
  DEV_ONLY_FEATURE,
  PAGES,
} from "../../../utils/constants";
import { path } from "../../../utils/routeHelpers";

const PARTNER_DISPLAY_NAMES = {
  AB: {
    en: "Alberta.ca Account",
    fr: "Compte Alberta.ca",
  },
  BC: {
    en: "BC Service Card",
    fr: "BC Service Card",
  },
  QC: {
    en: "Québec Digital Identity",
    fr: "Identité numérique du Québec",
  },
} as const;

type PartnerId = keyof typeof PARTNER_DISPLAY_NAMES;

function isPartnerId(value: string): value is PartnerId {
  return value in PARTNER_DISPLAY_NAMES;
}

export default function PartnerLinkSuccessPage() {
  const navigate = useNavigate();
  const { t } = useTranslation("idv");
  const { language, journeyType, partnerId } = useParams();

  if (!DEV_ONLY_FEATURE) {
    return null;
  }

  const normalizedPartnerId = (partnerId ?? "").toUpperCase();

  if (!isPartnerId(normalizedPartnerId)) {
    return null;
  }

  const currentLanguage =
    language === AVAILABLE_LANGUAGES.fr
      ? AVAILABLE_LANGUAGES.fr
      : AVAILABLE_LANGUAGES.en;
  const partnerName =
    PARTNER_DISPLAY_NAMES[normalizedPartnerId][currentLanguage];
  const idvInProgressPage = path(PAGES.idvInProgressIDVPage, {
    language,
    journeyType,
  });

  const handleContinue = () => {
    navigate(idvInProgressPage, {
      state: {
        verificationMethod: "provincial",
        province: normalizedPartnerId as "BC" | "AB" | "QC",
      },
    });
  };

  return (
    <GcdsContainer role="main" data-page-focus-target="true">
      <GcdsGrid columns="1" gap="450">
        <GcdsContainer>
          <GcdsHeading tag="h1" tabIndex={-1}>
            {t("PartnerLinkSuccess.heading", { partnerName })}
          </GcdsHeading>
        </GcdsContainer>

        <GcdsContainer>
          <AccessibleNotice
            noticeRole="info"
            noticeTitleTag="h2"
            noticeTitle={t("PartnerLinkSuccess.noticeTitle", {
              partnerName,
            })}
            className="notice-heading-no-character-limit"
          >
            <GcdsText>
              {t("PartnerLinkSuccess.noticeText", {
                partnerName,
              })}
            </GcdsText>
          </AccessibleNotice>
        </GcdsContainer>

        <GcdsGrid columns="max-content" gap="200">
          <GcdsButton type="button" onClick={handleContinue}>
            {t("PartnerLinkSuccess.continueButton")}
          </GcdsButton>
        </GcdsGrid>
      </GcdsGrid>
    </GcdsContainer>
  );
}
