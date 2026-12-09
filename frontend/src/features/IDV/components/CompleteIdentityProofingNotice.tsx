import { GcdsButton, GcdsText } from "@gcds-core/components-react";

import AccessibleNotice from "../../../components/InfoBlocks/AccessibleNotice";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";

import { PAGES } from "../../../utils/constants";
import { path } from "../../../utils/routeHelpers";
import { IDV_JOURNEY_TYPE } from "../constants";
import type { IdentityVerificationClaimsResponse } from "../api/identityVerificationApi";

type CompleteIdentityProofingNoticeProps = {
  claims: IdentityVerificationClaimsResponse | undefined;
};

export default function CompleteIdentityProofingNotice({
  claims,
}: CompleteIdentityProofingNoticeProps) {
  const { language } = useParams<{ language: string }>();
  const navigate = useNavigate();
  const { t } = useTranslation("idv");
  const startIdentityProofingPage = path(PAGES.idvStartIdentityProofingPage, {
    language,
    journeyType: IDV_JOURNEY_TYPE.START,
  });
  const InProgressIdentityProofingPage = path(
    PAGES.idvInPersonProofingInProgressPage,
    {
      language,
    },
  );

  const handleNavigation = () => {
    if (claims?.status === "pending" || claims?.status === "in_progress") {
      navigate(InProgressIdentityProofingPage, { state: { claims } });
    } else {
      navigate(startIdentityProofingPage);
    }
  };

  return (
    <AccessibleNotice
      noticeRole="info"
      noticeTitleTag="h2"
      noticeTitle={t("CompleteIdentityProofing.noticeTitle")}
    >
      <GcdsText>{t("CompleteIdentityProofing.noticeDescription")}</GcdsText>
      <GcdsButton
        type="button"
        buttonRole="secondary"
        onGcdsClick={handleNavigation}
      >
        {t("CompleteIdentityProofing.noticeCta")}
      </GcdsButton>
    </AccessibleNotice>
  );
}
