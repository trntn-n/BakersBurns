import React, { useEffect, useRef } from 'react';
import './legalPolicies.css';

const RefundPolicy = ({ onReachBottom }) => {
  const bottomRef = useRef(null);

  useEffect(() => {
    const bottomElement = bottomRef.current;

    if (!bottomElement || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && typeof onReachBottom === 'function') {
          onReachBottom(true);
        }
      },
      { threshold: 1 }
    );

    observer.observe(bottomElement);
    return () => observer.disconnect();
  }, [onReachBottom]);

  return (
    <main className="bb-legal-page bb-legal-refund-page">
      <article
        className="bb-legal-terms-document"
        aria-labelledby="bb-legal-refund-title"
      >
        <header className="bb-legal-terms-header">
          <span className="bb-legal-terms-eyebrow">BakersBurns policies</span>
          <h1 id="bb-legal-refund-title">Refund Policy</h1>
          <p className="bb-legal-terms-date">
            <strong>Effective date:</strong> July 28, 2026
          </p>
          <p className="bb-legal-terms-intro">
            This Policy explains when physical orders and event purchases may
            be cancelled, returned, replaced, or refunded.
          </p>
        </header>

        <div className="bb-legal-terms-content">
          <section className="bb-legal-terms-section">
            <h2>1. Contact Us First</h2>
            <p>
              To request a cancellation, return, replacement, or refund, email{' '}
              <a href="mailto:support@bakersburns.com">
                support@bakersburns.com
              </a>{' '}
              with your order email, order or event information, and a brief
              explanation. Please do not return an item until BakersBurns
              provides return instructions.
            </p>
          </section>

          <section className="bb-legal-terms-section">
            <h2>2. Physical Order Cancellations</h2>
            <p>
              You may request cancellation before an order enters production,
              customization, packing, or shipment. A request is not effective
              until BakersBurns confirms it. Because some items are made or
              customized promptly, we cannot guarantee that a cancellation
              request can be approved.
            </p>
          </section>

          <section className="bb-legal-terms-section">
            <h2>3. Custom and Personalized Products</h2>
            <p>
              Custom, personalized, made-to-order, and customer-created products
              are final sale after production or customization begins. We will,
              however, work with you when an item is defective, arrives damaged,
              or materially differs from the accepted order because of a
              BakersBurns error.
            </p>
            <p>
              Handmade variation in color, grain, burn pattern, placement, or
              appearance is not necessarily a defect when the item remains
              reasonably consistent with its description or approved design.
            </p>
          </section>

          <section className="bb-legal-terms-section">
            <h2>4. Damaged, Defective, Incorrect, or Missing Orders</h2>
            <p>
              Contact us promptly after delivery or the expected delivery date.
              Include photographs of the item and packaging when relevant. If we
              confirm a covered problem, we may provide a repair, replacement,
              refund, or another reasonable solution depending on the
              circumstances and available inventory.
            </p>
            <p>
              Keep the item and packaging until we finish reviewing the claim.
              BakersBurns will provide instructions and, when appropriate, cover
              reasonable return shipping for a confirmed BakersBurns error or
              covered defect.
            </p>
          </section>

          <section className="bb-legal-terms-section">
            <h2>5. Non-Custom Product Returns</h2>
            <p>
              Unless a product listing states otherwise, unused and
              non-customized products may be considered for return if you
              contact us within 14 days after delivery. Items must be returned
              in their original condition and packaging. Original shipping
              charges are not refundable unless the return results from a
              BakersBurns error or a covered defect.
            </p>
            <p>
              The customer is responsible for authorized return shipping for a
              change-of-mind return. BakersBurns may deduct loss in value caused
              by use, damage, missing parts, or inadequate return packaging.
            </p>
          </section>

          <section className="bb-legal-terms-section">
            <h2>6. Event Tickets — Customer Cancellations</h2>
            <p>
              The customer-cancellation and refund terms shown in the event
              listing at the time of purchase control. If the listing does not
              state a cancellation period, event tickets are final sale except
              when required by law or when BakersBurns approves a refund because
              of exceptional circumstances.
            </p>
            <p>
              Missing an event, arriving late, failing to review event
              requirements, or failing to receive an optional reminder does not
              automatically qualify for a refund. Contact us as early as
              possible if you cannot attend.
            </p>
          </section>

          <section className="bb-legal-terms-section">
            <h2>7. Events Cancelled by BakersBurns</h2>
            <p>
              If BakersBurns cancels an event, affected ticket purchasers will
              receive a refund to the original payment method as required by
              applicable law. We will send cancellation and refund information
              to the purchaser email associated with the reservation.
            </p>
          </section>

          <section className="bb-legal-terms-section">
            <h2>8. Rescheduled, Relocated, or Changed Events</h2>
            <p>
              If an event is postponed, rescheduled, relocated, or materially
              changed, BakersBurns will communicate the available options.
              Depending on applicable law and the nature of the change, options
              may include honoring the original ticket for the changed event,
              transferring the reservation, providing a credit, or issuing a
              refund.
            </p>
          </section>

          <section className="bb-legal-terms-section">
            <h2>9. Participant Removal</h2>
            <p>
              A participant removed for unsafe, unlawful, threatening, or
              materially disruptive conduct—or for refusing reasonable venue or
              safety instructions—is not automatically entitled to a refund.
              This does not limit any rights that cannot be waived by law.
            </p>
          </section>

          <section className="bb-legal-terms-section">
            <h2>10. How Refunds Are Issued</h2>
            <p>
              Approved refunds are generally issued to the original payment
              method. BakersBurns does not control how quickly Stripe, a bank, or
              a card issuer posts the credit. Unless disclosed before purchase
              and permitted by law, BakersBurns will not deduct a separate
              payment-processing fee from a refund required because BakersBurns
              cancelled an event or made an order error.
            </p>
          </section>

          <section className="bb-legal-terms-section">
            <h2>11. Chargebacks</h2>
            <p>
              Please contact us first so we can attempt to resolve a concern.
              Nothing in this Policy prevents you from exercising lawful rights
              with your payment provider. Knowingly submitting false or
              misleading chargeback information may result in account
              restriction and other remedies permitted by law.
            </p>
          </section>

          <section className="bb-legal-terms-section">
            <h2>12. Your Legal Rights</h2>
            <p>
              This Policy does not limit any refund, replacement, warranty, or
              consumer-protection right that cannot legally be waived.
            </p>
          </section>

          <div
            ref={bottomRef}
            className="bb-legal-terms-sentinel"
            aria-hidden="true"
          />
        </div>
      </article>
    </main>
  );
};

export default RefundPolicy;
