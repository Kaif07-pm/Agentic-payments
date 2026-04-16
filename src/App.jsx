import React, { useState, useEffect, useRef } from 'react';
import { PaymentSimulation } from './lib/PaymentSimulation';
import './index.css';

const RAILS = [
  { id: 'visa', label: 'Visa', icon: '💳', color: '#1a73e8', network: 'VisaNet · IC Connect', tag: 'Intelligent Commerce' },
  { id: 'mastercard', label: 'Mastercard', icon: '🟠', color: '#ff5f00', network: 'Banknet · Agent Pay', tag: 'Agent Pay + KYA' },
  { id: 'upi', label: 'UPI', icon: '🇮🇳', color: '#00b86b', network: 'NPCI · IMPS', tag: 'Reserve Pay (SBMD)' },
];

const FLOW_STAGES = [
  { id: 'idle', label: 'Idle', icon: '○' },
  { id: 'intent', label: 'Intent', icon: '🧠', description: 'IntentMandate captures the user\'s purchase scope, merchant constraints, and expiry. This is the first cryptographic layer.' },
  { id: 'cart', label: 'Cart', icon: '🛒', description: 'CartMandate wraps a W3C PaymentRequest signed by the merchant. Tamper-proof price guarantee.' },
  { id: 'rail_select', label: 'Rail Select', icon: '🔀', description: 'AP2 is rail-agnostic. The same mandate chain routes to Visa, Mastercard, or UPI based on the user\'s payment method.' },
  { id: 'payment', label: 'Processing', icon: '⚡', description: 'PaymentMandate submitted to the selected rail. Cryptographic verification replaces OTP/PIN.' },
  { id: 'authorized', label: 'Authorized', icon: '✅', description: 'Bank validated the mandate chain. No OTP needed. Agent-initiated, bank-trusted payment complete.' },
];

function App() {
  const [simulation, setSimulation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [agentIds, setAgentIds] = useState(null);
  const [intentMandateData, setIntentMandateData] = useState(null);
  const [cartMandateData, setCartMandateData] = useState(null);
  const [paymentMandateData, setPaymentMandateData] = useState(null);
  const [verificationResult, setVerificationResult] = useState(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [flowStage, setFlowStage] = useState('idle');
  const [railsLogs, setRailsLogs] = useState([]);
  const [isRailsActive, setIsRailsActive] = useState(false);
  const [selectedRail, setSelectedRail] = useState(null);
  const [railMethodData, setRailMethodData] = useState(null);
  const messagesEndRef = useRef(null);
  const railsEndRef = useRef(null);

  useEffect(() => {
    const init = async () => {
      const sim = new PaymentSimulation();
      const ids = await sim.initialize();
      setSimulation(sim);
      setAgentIds(ids);
      setMessages([{ sender: 'agent', text: 'AP2 Agents online. What would you like to buy?' }]);
    };
    init();
  }, []);

  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);
  useEffect(() => { railsEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [railsLogs]);

  const handleSend = async () => {
    if (!inputValue.trim() || !simulation || isProcessing) return;
    const userText = inputValue;
    setInputValue('');
    setMessages(prev => [...prev, { sender: 'user', text: userText }]);
    setIsProcessing(true);
    setFlowStage('idle');
    setRailsLogs([]);
    setSelectedRail(null);
    setRailMethodData(null);
    setIntentMandateData(null);
    setCartMandateData(null);
    setPaymentMandateData(null);
    setVerificationResult(null);

    try {
      const intentMandate = await simulation.createIntent(userText, 1000);
      setIntentMandateData(intentMandate);
      setFlowStage('intent');
      setMessages(prev => [...prev, { sender: 'agent', text: `Intent Mandate created. Sourcing items...` }]);

      await new Promise(r => setTimeout(r, 900));

      const mockedItems = userText.toLowerCase().includes('ticket') ? [
        { id: 'tkt_1', name: 'VIP Concert Ticket', quantity: 2, unitPrice: 200 }
      ] : userText.toLowerCase().includes('shoe') ? [
        { id: 'shoe_1', name: 'Premium Running Shoes', quantity: 1, unitPrice: 180 }
      ] : [
        { id: 'item_1', name: 'Premium ' + userText.split(' ').slice(-1)[0], quantity: 1, unitPrice: 150 }
      ];

      const cartMandate = await simulation.createCart(intentMandate, mockedItems);
      setCartMandateData(cartMandate);
      setFlowStage('cart');
      setMessages(prev => [...prev, { sender: 'agent', text: `Cart locked by merchant. Choose your payment rail to proceed.` }]);

      await new Promise(r => setTimeout(r, 300));
      setFlowStage('rail_select');
    } catch (e) {
      setMessages(prev => [...prev, { sender: 'agent', text: `Error: ${e.message}` }]);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSelectRail = (railId) => {
    setSelectedRail(railId);
  };

  const handleConfirmPurchase = async () => {
    if (!simulation || !cartMandateData || !selectedRail || isProcessing) return;
    setIsProcessing(true);
    setIsRailsActive(true);
    setRailsLogs([]);
    setFlowStage('payment');
    const rail = RAILS.find(r => r.id === selectedRail);
    setMessages(prev => [...prev, { sender: 'user', text: `Pay via ${rail.icon} ${rail.label}` }]);
    setMessages(prev => [...prev, { sender: 'agent', text: `Routing PaymentMandate to ${rail.network}...` }]);

    try {
      const result = await simulation.createAndVerifyPayment(intentMandateData, cartMandateData, selectedRail);

      for (const step of result.simulationSteps) {
        setRailsLogs(prev => [...prev, step]);
        await new Promise(r => setTimeout(r, 700));
      }

      setPaymentMandateData(result.mandate);
      setVerificationResult(result.verificationResult);
      setRailMethodData(result.railMethodData);
      setFlowStage('authorized');
      setMessages(prev => [...prev, { sender: 'agent', text: `✅ Authorized via ${rail.label}! AP2 mandate verified. No OTP/PIN needed.` }]);
    } catch (e) {
      setMessages(prev => [...prev, { sender: 'agent', text: `Error: ${e.message}` }]);
    } finally {
      setIsProcessing(false);
      setIsRailsActive(false);
    }
  };

  const stageInfo = FLOW_STAGES.find(s => s.id === flowStage);
  const activeRail = RAILS.find(r => r.id === selectedRail);

  return (
    <div className="app-container">

      {/* ═══ LEFT: Chat ═══ */}
      <div className="glass-panel chat-section">
        <div className="chat-header">
          <div>
            <h1>Agentic Commerce</h1>
            <p>AP2 Protocol · Multi-Rail {agentIds && <span className="pulse-indicator" />}</p>
          </div>
          <div className="stage-badge" data-stage={flowStage}>
            {stageInfo?.icon} {stageInfo?.label}
          </div>
        </div>

        <div className="chat-messages">
          {messages.map((m, i) => (
            <div key={i} className={`message ${m.sender}`}>{m.text}</div>
          ))}
          {isProcessing && !isRailsActive && <div className="message agent typing"><span /><span /><span /></div>}

          {/* Rail selector + confirm */}
          {flowStage === 'rail_select' && !isProcessing && (
            <div className="confirm-card">
              <div className="confirm-card-title">Choose Payment Rail</div>
              <div className="confirm-breakdown">
                {cartMandateData.contents.payment_request.details.display_items.map((item, i) => (
                  <div key={i} className="confirm-row"><span>{item.label}</span><span>${item.amount.value}</span></div>
                ))}
                <div className="confirm-row total">
                  <span>Total</span>
                  <span>${cartMandateData.contents.payment_request.details.total.amount.value}</span>
                </div>
              </div>

              <div className="rail-selector">
                {RAILS.map(rail => (
                  <button key={rail.id}
                    className={`rail-option ${selectedRail === rail.id ? 'selected' : ''}`}
                    style={{ '--rail-color': rail.color }}
                    onClick={() => handleSelectRail(rail.id)}>
                    <span className="rail-icon">{rail.icon}</span>
                    <div className="rail-info">
                      <span className="rail-name">{rail.label}</span>
                      <span className="rail-tag">{rail.tag}</span>
                    </div>
                  </button>
                ))}
              </div>

              <button className="action-btn" onClick={handleConfirmPurchase} disabled={!selectedRail}>
                {selectedRail ? `⚡ Send Mandate via ${RAILS.find(r=>r.id===selectedRail)?.label}` : 'Select a rail'}
              </button>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <div className="chat-input-container">
          <input className="chat-input" value={inputValue}
            onChange={e => setInputValue(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSend()}
            placeholder="e.g. buy 2 vip concert tickets" disabled={isProcessing} />
          <button className="send-btn" onClick={handleSend} disabled={!inputValue.trim() || isProcessing}>Send</button>
        </div>
      </div>

      {/* ═══ MIDDLE: Mandate Ledger ═══ */}
      <div className="glass-panel ledger-section">
        <div className="inspector-header">
          <h2>📋 Mandate Ledger</h2>
          {verificationResult && <span className="mandate-status">CONSENSUS ✓</span>}
        </div>

        <div className="flow-tracker">
          {FLOW_STAGES.filter(s => !['idle','rail_select'].includes(s.id)).map((stage, i) => (
            <div key={stage.id} className={`flow-step ${flowStage === stage.id ? 'active' : ''} ${isStageComplete(stage.id, flowStage) ? 'done' : ''}`}>
              <div className="flow-dot">{stage.icon}</div>
              <div className="flow-label">{stage.label}</div>
              {i < 3 && <div className="flow-line" />}
            </div>
          ))}
        </div>

        {stageInfo?.description && <div className="stage-description">{stageInfo.description}</div>}

        <div className="mandates-container">
          {!intentMandateData && <p className="empty-hint">Waiting for user intent...</p>}

          {intentMandateData && (
            <div className="mandate-card" data-type="intent">
              <div className="mandate-header">
                <span className="mandate-title">🧠 Intent Mandate</span>
                <span className="mandate-badge">AP2 Signed</span>
              </div>
              <div className="mandate-explainer">User's purchase intent encoded as a verifiable, expiring credential.</div>
              <pre className="json-viewer">{JSON.stringify({
                natural_language_description: intentMandateData.natural_language_description,
                merchants: intentMandateData.merchants,
                intent_expiry: intentMandateData.intent_expiry,
                requires_refundability: intentMandateData.requires_refundability,
              }, null, 2)}</pre>
            </div>
          )}

          {cartMandateData && (
            <div className="mandate-card" data-type="cart">
              <div className="mandate-header">
                <span className="mandate-title">🛒 Cart Mandate</span>
                <span className="mandate-badge">Merchant JWT</span>
              </div>
              <div className="mandate-explainer">W3C PaymentRequest signed by merchant. Tamper-proof cart.</div>
              <div className="cart-preview">
                {cartMandateData.contents.payment_request.details.display_items.map((item, i) => (
                  <div key={i} className="cart-item"><span>{item.label}</span><span>${item.amount.value}</span></div>
                ))}
                <div className="cart-total">
                  <span>Total</span>
                  <span>${cartMandateData.contents.payment_request.details.total.amount.value}</span>
                </div>
              </div>
            </div>
          )}

          {/* Rail method data */}
          {railMethodData && (
            <div className="mandate-card" data-type="rail">
              <div className="mandate-header">
                <span className="mandate-title" style={{ color: activeRail?.color }}>{activeRail?.icon} PaymentMethodData</span>
                <span className="mandate-badge" style={{ background: activeRail?.color + '22', color: activeRail?.color }}>{activeRail?.label}</span>
              </div>
              <div className="mandate-explainer">Rail-specific data carried in AP2's generic <code>PaymentMethodData.data</code> dict — no protocol changes needed.</div>
              <pre className="json-viewer" style={{ color: activeRail?.color }}>{JSON.stringify(railMethodData, null, 2)}</pre>
            </div>
          )}

          {paymentMandateData && (
            <div className="mandate-card" data-type="payment">
              <div className="mandate-header">
                <span className="mandate-title" style={{ color: 'var(--success)' }}>⚡ Payment Mandate</span>
                <span className="mandate-badge authorized">Authorized</span>
              </div>
              <div className="mandate-explainer">Final bundle: intent hash + cart hash + user VC. This is what the bank received instead of OTP/PIN.</div>
              <pre className="json-viewer" style={{ color: 'var(--success)' }}>{JSON.stringify({
                payment_mandate_id: paymentMandateData.payment_mandate_contents?.payment_mandate_id,
                method: paymentMandateData.payment_mandate_contents?.payment_response?.method_name,
                rail_details: paymentMandateData.payment_mandate_contents?.payment_response?.details,
                user_vc: paymentMandateData.user_authorization?.substring(0, 40) + '...',
              }, null, 2)}</pre>
            </div>
          )}
        </div>
      </div>

      {/* ═══ RIGHT: Payment Rails Terminal ═══ */}
      <div className="glass-panel rails-section">
        <div className="inspector-header">
          <h2>🏦 Payment Rails</h2>
          <span className={`rails-status ${isRailsActive ? 'active' : flowStage === 'authorized' ? 'done' : ''}`}>
            {isRailsActive ? '● LIVE' : flowStage === 'authorized' ? '✓ COMPLETE' : '○ STANDBY'}
          </span>
        </div>

        {/* Idle state: explain all 3 rails */}
        {flowStage === 'idle' && (
          <div className="rails-explainer">
            <div className="explainer-title">AP2 routes to any rail</div>
            <div className="rail-cards-grid">
              {RAILS.map(rail => (
                <div key={rail.id} className="rail-info-card" style={{ borderColor: rail.color + '44' }}>
                  <div className="ric-header" style={{ color: rail.color }}>{rail.icon} {rail.label}</div>
                  <div className="ric-network">{rail.network}</div>
                  <div className="ric-tag">{rail.tag}</div>
                </div>
              ))}
            </div>
            <div className="explainer-note">Same AP2 mandate chain. Different settlement rails. User picks at checkout.</div>
          </div>
        )}

        {/* Rail select hint */}
        {flowStage === 'rail_select' && !isRailsActive && (
          <div className="rails-explainer">
            <div className="explainer-title">Select a payment rail</div>
            <div className="rail-cards-grid">
              {RAILS.map(rail => (
                <div key={rail.id} className={`rail-info-card ${selectedRail === rail.id ? 'highlight' : ''}`} style={{ borderColor: selectedRail === rail.id ? rail.color : rail.color + '44' }}>
                  <div className="ric-header" style={{ color: rail.color }}>{rail.icon} {rail.label}</div>
                  <div className="ric-network">{rail.network}</div>
                  <div className="ric-tag">{rail.tag}</div>
                </div>
              ))}
            </div>
            {selectedRail && <div className="explainer-note" style={{color: activeRail?.color}}>→ PaymentMandate will route through {activeRail?.network}</div>}
          </div>
        )}

        {/* Live terminal */}
        {(railsLogs.length > 0 || isRailsActive) && (
          <div className="rails-terminal">
            <div className="terminal-header">
              <div className="dots"><span /><span /><span /></div>
              <span>{activeRail ? `${activeRail.icon} ${activeRail.network} · AP2 Verification` : 'Payment Rails'}</span>
            </div>
            <div className="terminal-body">
              {railsLogs.map((log, i) => (
                <div key={i} className={`rail-log-entry ${log.type}`}>
                  <div className="rail-log-phase">[{log.phase}]</div>
                  <div className="rail-log-content">
                    <div className="rail-log-label">{log.icon} {log.label}</div>
                    <div className="rail-log-detail">{log.detail}</div>
                  </div>
                </div>
              ))}
              {isRailsActive && <div className="rail-log-entry cursor">● Processing...</div>}
              <div ref={railsEndRef} />
            </div>
          </div>
        )}

        {/* Post-auth: what happened */}
        {flowStage === 'authorized' && activeRail && (
          <div className="banking-integration">
            <div className="integration-title">How {activeRail.label} processed this</div>
            <div className="integration-steps">
              {selectedRail === 'visa' && <>
                <IntStep n="1" t="IC Connect On-Ramp" d="Visa's protocol-agnostic platform accepted the AP2 mandate and mapped it to Visa token infrastructure." />
                <IntStep n="2" t="TAP Handshake" d="Trusted Agent Protocol verified the merchant. Agent DID matched Visa IC registry." />
                <IntStep n="3" t="3DS Bypassed" d="AP2 mandate chain + TAP satisfied SCA requirements. No OTP challenge triggered." />
                <IntStep n="4" t="VisaNet Settlement" d="Transaction authorized via ISO 8583. Merchant funded T+1 via VisaNet." />
              </>}
              {selectedRail === 'mastercard' && <>
                <IntStep n="1" t="Agent Pay Activated" d="Mastercard's agent payment module received the AP2 mandate and extracted the Agentic Token." />
                <IntStep n="2" t="Know Your Agent" d="Agent DID verified in MC Agent Suite. Trust level: HIGH. KYA protocol confirmed." />
                <IntStep n="3" t="SCA Exemption" d="Agentic Token + AP2 VC satisfied PSD2 Article 97. No biometric/OTP challenge." />
                <IntStep n="4" t="Banknet Settlement" d="Transaction cleared through Banknet. Merchant settlement T+1." />
              </>}
              {selectedRail === 'upi' && <>
                <IntStep n="1" t="Reserve Pay Block" d="User entered UPI PIN once during intent creation. ₹ blocked in bank account." />
                <IntStep n="2" t="NPCI Switch Routing" d="AP2 Meta tags detected in ReqPay XML. AGENT_PAY transaction type routed to AP2 module." />
                <IntStep n="3" t="PIN Bypassed (SBMD)" d="Funds already blocked. UPI PIN not required for debit. RBI 2FA satisfied by initial block." />
                <IntStep n="4" t="IMPS Settlement" d="Real-time settlement via IMPS. Merchant credited instantly. Unused block auto-released." />
              </>}
            </div>
          </div>
        )}

        {flowStage === 'idle' && <div className="rails-hint">Submit a purchase to see the live payment rails simulation →</div>}
      </div>
    </div>
  );
}

function IntStep({ n, t, d }) {
  return (
    <div className="int-step">
      <div className="int-step-num">{n}</div>
      <div className="int-step-body"><strong>{t}</strong><p>{d}</p></div>
    </div>
  );
}

function isStageComplete(stageId, current) {
  const order = ['intent', 'cart', 'rail_select', 'payment', 'authorized'];
  return order.indexOf(current) > order.indexOf(stageId);
}

export default App;
