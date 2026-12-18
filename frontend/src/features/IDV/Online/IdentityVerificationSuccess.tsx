import {
  GcdsButton,
  GcdsGrid,
  GcdsText,
  GcdsContainer,
  GcdsHeading,
} from "@gcds-core/components-react";

import AccessibleNotice from "../../../components/InfoBlocks/AccessibleNotice";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router";
import { PAGES } from "../../../utils/constants";
import { path } from "../../../utils/routeHelpers";

export default function IdentityVerificationSuccess() {
  const navigate = useNavigate();
  const { language, journeyType } = useParams();
  const { t } = useTranslation("idv");
  const { t: tLayout } = useTranslation("layout");
  const { t: tCommon } = useTranslation("common");

  const detailsConfirmationPage = path(PAGES.idvDetailsConfirmationPage, {
    language,
    journeyType,
  });

  return (
    <GcdsContainer role="main">
      <GcdsGrid columns="1" gap="450">
        <GcdsContainer>
          <GcdsHeading tag="h1">
            {t("IdentityVerificationSuccess.heading")}
          </GcdsHeading>
        </GcdsContainer>

        <GcdsContainer>
          <AccessibleNotice
            noticeRole="info"
            noticeTitleTag="h2"
            noticeTitle={t("IdentityVerificationSuccess.moreInfoTitle")}
          >
            <GcdsText>
              {t("IdentityVerificationSuccess.moreInfoBody", {
                appName: tLayout("TopNavBar.appName"),
              })}
            </GcdsText>
          </AccessibleNotice>
        </GcdsContainer>

        <GcdsGrid columns="max-content max-content" gap="200">
          <GcdsButton
            type="button"
            onClick={() => {
              navigate(detailsConfirmationPage);
            }}
          >
            {tCommon("Button.continue")}
          </GcdsButton>
        </GcdsGrid>
      </GcdsGrid>
    </GcdsContainer>
  );
}
