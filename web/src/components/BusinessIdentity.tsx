import { BUSINESS } from "@/lib/business";
import styles from "./BusinessIdentity.module.css";

export default function BusinessIdentity() {
  return <section className={styles.identity} aria-label="Registered business details">
    <h2>Registered business details</h2>
    <dl>
      <dt>Trade name</dt><dd>{BUSINESS.tradeName}</dd>
      <dt>Legal name</dt><dd>{BUSINESS.legalName}</dd>
      <dt>Business type</dt><dd>{BUSINESS.constitution}</dd>
      <dt>GSTIN</dt><dd className={styles.gstin}>{BUSINESS.gstin}</dd>
      <dt>Business address</dt><dd><address>{BUSINESS.address}</address></dd>
    </dl>
  </section>;
}
