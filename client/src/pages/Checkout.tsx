import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { useCart } from "@/hooks/useCart";
import { Layout } from "@/components/Layout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useMutation } from "@tanstack/react-query";
import { Loader2, CreditCard, Smartphone, DollarSign } from "lucide-react";
import { useLocation } from "wouter";
import { useShopStatus, whatsappOrderUrl } from "@/hooks/useShopStatus";
import { FulfilmentPicker, EMPTY_FULFILMENT } from "@/components/FulfilmentPicker";
import { useDeliveryQuote } from "@/hooks/useDelivery";
import { serverMessage } from "@/lib/errors";

export function Checkout() {
  const { user, isAuthenticated, isLoading: authLoading } = useAuth();
  const { items } = useCart();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [paymentMethod, setPaymentMethod] = useState("paynow");
  const { ordersOpen, paynowReady, isLoading: statusLoading } = useShopStatus();
  const [fulfilment, setFulfilment] = useState(EMPTY_FULFILMENT);
  const { quote, missing, totalCents } = useDeliveryQuote(fulfilment, items);
  const [phoneNumber, setPhoneNumber] = useState("");
  const [email, setEmail] = useState("");

  const total = totalCents / 100; // prices are stored in cents

  useEffect(() => {
    if (authLoading) return; // wait until we know whether the customer is signed in
    if (!isAuthenticated) {
      toast({
        title: "Authentication Required",
        description: "Please log in to proceed with checkout",
        variant: "destructive",
      });
      setLocation("/");
      return;
    }

    if (items.length === 0) {
      toast({
        title: "Empty Cart",
        description: "Your cart is empty. Add items before checking out.",
        variant: "destructive",
      });
      setLocation("/");
      return;
    }

    if (user && typeof user === 'object' && 'email' in user && user.email) {
      setEmail(user.email as string);
    }
  }, [authLoading, isAuthenticated, items.length, user, toast, setLocation]);

  const createPaymentMutation = useMutation({
    mutationFn: async (paymentData: any) => {
      const response = await apiRequest("POST", "/api/create-paynow-payment", paymentData);
      return response.json();
    },
    onSuccess: (data) => {
      if (data.pollUrl) {
        // Redirect to Paynow payment page
        window.location.href = data.redirectUrl;
      } else {
        toast({
          title: "Payment Error",
          description: data.error || "Failed to create payment",
          variant: "destructive",
        });
      }
    },
    onError: (error: any) => {
      toast({
        title: "Payment Error",
        description: serverMessage(error, "Failed to process payment"),
        variant: "destructive",
      });
    },
  });

  const handlePayment = () => {
    if (!phoneNumber.trim()) {
      toast({
        title: "Phone Number Required",
        description: "Please enter your mobile number for Paynow payment",
        variant: "destructive",
      });
      return;
    }

    if (!email.trim()) {
      toast({
        title: "Email Required",
        description: "Please enter your email address",
        variant: "destructive",
      });
      return;
    }

    if (missing) {
      toast({ title: "Check your delivery details", description: missing, variant: "destructive" });
      return;
    }

    const paymentData = {
      items: items.map(item => ({
        productId: item.product.id,
        quantity: item.quantity,
        price: item.product.price,
        name: item.product.name,
      })),
      total: total,
      paymentMethod: paymentMethod,
      phoneNumber: phoneNumber,
      email: email,
      fulfilment,
      customerName: user && typeof user === 'object' && 'firstName' in user && 'lastName' in user && (user as any).firstName && (user as any).lastName 
        ? `${(user as any).firstName} ${(user as any).lastName}` 
        : (user && typeof user === 'object' && 'email' in user && (user as any).email) || "Customer",
    };

    createPaymentMutation.mutate(paymentData);
  };

  if (authLoading || statusLoading || !isAuthenticated || items.length === 0) {
    return null;
  }

  if (!ordersOpen) {
    return (
      <Layout>
        <div className="min-h-[60vh] flex items-center justify-center px-4 py-16">
          <Card className="max-w-lg w-full text-center">
            <CardHeader>
              <CardTitle>Online ordering is paused</CardTitle>
              <CardDescription>
                LPG prices change daily, so we're taking orders by phone and WhatsApp for now.
                Call +263 78 909 8155 or WhatsApp us for today's price and delivery.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild className="w-full">
                <a href={whatsappOrderUrl(items.map((i) => `${i.quantity} x ${i.product.name}`).join(", "))} target="_blank" rel="noopener noreferrer">
                  WhatsApp your order
                </a>
              </Button>
            </CardContent>
          </Card>
        </div>
      </Layout>
    );
  }

  return (
    <Layout>
      <div className="min-h-screen bg-gray-50 py-8">
        <div className="max-w-4xl mx-auto px-4">
          <div className="grid md:grid-cols-2 gap-8">
            {/* Order Summary */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <DollarSign className="h-5 w-5" />
                  Order Summary
                </CardTitle>
                <CardDescription>
                  Review your order before payment
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {items.map((item) => (
                  <div key={item.product.id} className="flex justify-between items-center py-2 border-b">
                    <div>
                      <h4 className="font-medium">{item.product.name}</h4>
                      <p className="text-sm text-gray-600">
                        ${(item.product.price / 100).toFixed(2)} × {item.quantity}
                      </p>
                    </div>
                    <p className="font-medium">
                      ${((item.product.price * item.quantity) / 100).toFixed(2)}
                    </p>
                  </div>
                ))}
                {fulfilment.method === "deliver" && !quote.error && (
                  <div className="flex justify-between items-center py-2">
                    <span>Delivery{fulfilment.area ? ` to ${fulfilment.area}` : ""}</span>
                    <span className="font-medium">{quote.fee === null ? "To be confirmed" : quote.fee === 0 ? "Included" : `$${(quote.fee / 100).toFixed(2)}`}</span>
                  </div>
                )}
                <div className="pt-4 border-t">
                  <div className="flex justify-between items-center text-lg font-bold">
                    <span>Total:</span>
                    <span>${total.toFixed(2)}</span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Payment Form */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CreditCard className="h-5 w-5" />
                  Payment Details
                </CardTitle>
                <CardDescription>
                  Pay securely using Paynow mobile payments
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Payment Method Selection */}
                <div className="space-y-3">
                  <Label>Payment Method</Label>
                  <div className="grid gap-3">
                    <div 
                      className={`p-4 border rounded-lg cursor-pointer transition-colors ${
                        paymentMethod === "paynow" 
                          ? "border-blue-500 bg-blue-50" 
                          : "border-gray-200 hover:border-gray-300"
                      }`}
                      onClick={() => setPaymentMethod("paynow")}
                    >
                      <div className="flex items-center gap-3">
                        <img src="/images/paynow-badge.png" alt="" className="h-12 w-12 shrink-0" />
                        <div>
                          <h4 className="font-medium">Paynow</h4>
                          <p className="text-sm text-gray-600">
                            Pay using EcoCash, OneMoney, or Visa/Mastercard
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <FulfilmentPicker value={fulfilment} onChange={setFulfilment} quote={quote} />

                {/* Customer Details */}
                <div className="space-y-4">
                  <div>
                    <Label htmlFor="email">Email Address</Label>
                    <Input
                      id="email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="your@email.com"
                      required
                    />
                  </div>

                  <div>
                    <Label htmlFor="phone">Mobile Number</Label>
                    <Input
                      id="phone"
                      type="tel"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="0771234567"
                      required
                    />
                    <p className="text-sm text-gray-600 mt-1">
                      Enter your mobile number for Paynow payment
                    </p>
                  </div>
                </div>

                {/* Payment Button */}
                <Button
                  onClick={handlePayment}
                  disabled={createPaymentMutation.isPending || !paynowReady}
                  className="w-full"
                  size="lg"
                >
                  {createPaymentMutation.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Processing Payment...
                    </>
                  ) : (
                    <>
                      <Smartphone className="mr-2 h-4 w-4" />
                      Pay ${total.toFixed(2)} with Paynow
                    </>
                  )}
                </Button>

                {!paynowReady && (
                  <p className="text-sm text-red-700 text-center">Online payment is not available right now. Please go back to your cart and choose Pay on Delivery / Collection.</p>
                )}

                <div className="text-center">
                  <p className="text-sm text-gray-600">
                    Secure payment powered by Paynow
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </Layout>
  );
}