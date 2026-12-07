import BadgeView from "../../../components/trust/BadgeView";

/** Pilot badge page. The badge is loaded in the browser so the holder's token is attached. */
export default async function BadgePage({ params }: PageProps<"/badges/[id]">) {
  const { id } = await params;
  return <BadgeView badgeId={id} />;
}
