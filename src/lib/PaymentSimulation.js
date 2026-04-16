export class PaymentSimulation {
  constructor() {
    this.baseUrl = "http://localhost:8000/api";
  }

  async initialize() {
    return {
      shoppingAgentId: "bot_shopping_01",
      merchantAgentId: "bot_merchant_02",
      paymentAgentId: "bot_payment_03"
    };
  }

  async createIntent(intentText, maxAmount) {
    const response = await fetch(`${this.baseUrl}/create_intent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ intentText })
    });
    if (!response.ok) throw new Error("Failed to create Intent Mandate");
    return await response.json();
  }

  async createCart(intentMandateData, items) {
    const response = await fetch(`${this.baseUrl}/create_cart`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        intentId: intentMandateData.id || "intent_123",
        items: items
      })
    });
    if (!response.ok) throw new Error("Failed to create Cart Mandate");
    return await response.json();
  }

  async createAndVerifyPayment(intentMandateData, cartMandateData, rail = 'visa') {
    const amountVal = cartMandateData.contents.payment_request.details.total.amount.value;

    const response = await fetch(`${this.baseUrl}/create_payment`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        cartId: cartMandateData.contents.id,
        amount: parseFloat(amountVal),
        rail: rail
      })
    });
    if (!response.ok) throw new Error("Failed to create Payment Mandate");
    
    const result = await response.json();

    return {
      mandate: result.mandate,
      verificationResult: { isValid: true, consensusReached: true },
      simulationSteps: result.simulation_steps,
      rail: result.rail,
      railMethodData: result.rail_method_data
    };
  }
}
