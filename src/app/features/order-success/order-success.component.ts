import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  inject,
  OnInit,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { OrderService } from '../../core/services/order.service';
import { ToastService } from '../../core/services/toast.service';
import { OrderTrackingService } from '../track-order/order-tracking.service';
import { LanguageService } from '../../core/services/language.service';
import {
  Order,
  OrderItem,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
} from '../../core/models/order.model';
import { Product } from '../../core/models/product.model';
import { generateWhatsAppLink, STORE_WA_NUMBER } from '../../core/utils/whatsapp.util';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-order-success',
  templateUrl: './order-success.component.html',
  styleUrls: ['./order-success.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderSuccessComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly orderService = inject(OrderService);
  private readonly trackingService = inject(OrderTrackingService);
  private readonly toastService = inject(ToastService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly translate = inject(TranslateService);
  readonly languageService = inject(LanguageService);

  order: Order | null = null;
  isLoading = true;
  orderNumber = '';
  searchQuery = '';
  copiedLink = false;
  copiedOrderNumber = false;

  get storedToken(): string | null {
    const stored = this.trackingService.getFromStorage();
    if (stored && stored.orderNumber === this.order?.orderNumber) {
      return stored.trackingToken;
    }
    return null;
  }

  get trackingUrl(): string {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    if (this.storedToken) {
      return `${origin}/track?id=${this.order?.orderNumber}&token=${this.storedToken}`;
    }
    return `${origin}/track?id=${this.order?.orderNumber ?? ''}`;
  }

  get trackOrderPageUrl(): string {
    if (this.storedToken) {
      return `/track?id=${this.order?.orderNumber}&token=${this.storedToken}`;
    }
    return `/track?id=${this.order?.orderNumber ?? ''}`;
  }

  ngOnInit(): void {
    this.route.paramMap
      .pipe(
        map((params) => params.get('orderNumber') ?? ''),
        switchMap((orderNumber) => {
          this.orderNumber = orderNumber.trim();
          this.searchQuery = this.orderNumber;
          if (!this.orderNumber) {
            this.isLoading = false;
            this.cdr.markForCheck();
            return of(null);
          }
          this.isLoading = true;
          this.cdr.markForCheck();
          return this.orderService.getOrderByNumber(this.orderNumber).pipe(
            catchError((err) => {
              console.error('Failed to load order:', err);
              return of(null);
            })
          );
        }),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe((order) => {
        this.order = order;
        this.isLoading = false;
        this.cdr.markForCheck();
      });
  }

  copyTrackingLink(): void {
    if (!this.trackingUrl) return;
    navigator.clipboard.writeText(this.trackingUrl).then(() => {
      this.copiedLink = true;
      const msg = this.languageService.currentLang === 'ar' ? 'تم نسخ رابط التتبع بنجاح' : 'Tracking link copied!';
      this.toastService.show(msg, 'success');
      this.cdr.markForCheck();
      setTimeout(() => {
        this.copiedLink = false;
        this.cdr.markForCheck();
      }, 3000);
    });
  }

  copyOrderNumber(): void {
    if (!this.order?.orderNumber) return;
    navigator.clipboard.writeText(this.order.orderNumber).then(() => {
      this.copiedOrderNumber = true;
      const msg = this.languageService.currentLang === 'ar' ? 'تم نسخ رقم الطلب بنجاح' : 'Order number copied!';
      this.toastService.show(msg, 'success');
      this.cdr.markForCheck();
      setTimeout(() => {
        this.copiedOrderNumber = false;
        this.cdr.markForCheck();
      }, 2500);
    });
  }

  searchOrder(num: string): void {
    const cleanNum = num.trim().toUpperCase();
    if (!cleanNum) return;
    this.router.navigate(['/order-success', cleanNum]);
  }

  getStatusStep(status?: string): number {
    switch (status?.toLowerCase()) {
      case 'pending': return 1;
      case 'processing': return 2;
      case 'shipped': return 3;
      case 'delivered': return 4;
      default: return 1;
    }
  }

  isStepComplete(stepIndex: number, status?: string): boolean {
    const current = this.getStatusStep(status);
    return current >= stepIndex;
  }

  isStepActive(stepIndex: number, status?: string): boolean {
    return this.getStatusStep(status) === stepIndex;
  }

  getStatusTitle(status?: string): string {
    const isAr = this.languageService.currentLang === 'ar';
    switch (status?.toLowerCase()) {
      case 'pending':
        return isAr ? 'شكراً لتسوقك معنا! تم تأكيد طلبك بنجاح' : 'Thank you for your purchase! Your order is confirmed.';
      case 'processing':
        return isAr ? 'طلبك قيد التجهيز والتعبئة بالمستودع' : 'Your order is being processed in our warehouse.';
      case 'shipped':
        return isAr ? 'طلبك تم شحنه وهو الآن في الطريق إليك' : 'Your order has been shipped and is on the way!';
      case 'delivered':
        return isAr ? 'تم تسليم الطلب بنجاح' : 'Your order has been delivered successfully!';
      case 'cancelled':
        return isAr ? 'تم إلغاء هذا الطلب' : 'This order has been cancelled.';
      default:
        return isAr ? 'شكراً لتسوقك معنا! تم تأكيد طلبك بنجاح' : 'Thank you for your purchase! Your order is confirmed.';
    }
  }

  getStatusDescription(status?: string): string {
    const isAr = this.languageService.currentLang === 'ar';
    switch (status?.toLowerCase()) {
      case 'pending':
        return isAr
          ? 'تم تسجيل طلبك بنجاح وسيقوم فريقنا بمراجعته وتجهيزه للشحن بأسرع وقت.'
          : 'Your order was placed successfully. Our team will review and prepare it for dispatch shortly.';
      case 'processing':
        return isAr
          ? 'يتم الآن فحص وتغليف منتجاتك بعناية في مستودعات فيتاتريكس لضمان أعلى جودة.'
          : 'Your products are being inspected and packed in our warehouse with highest quality care.';
      case 'shipped':
        return isAr
          ? 'شحنتك خرجت مع مندوب الشحن وسيقوم بالاتصال بك هاتفياً لتسليم الطلب.'
          : 'Your package is on the way with our delivery partner and they will contact you soon.';
      case 'delivered':
        return isAr
          ? 'تم تسليم الشحنة بنجاح واستلام المبلغ. نتمنى لك دوام الصحة والعافية!'
          : 'Your order has been delivered. Wishing you good health and vitality with Vitatrex!';
      case 'cancelled':
        return isAr
          ? 'تم إلغاء هذا الطلب. إذا كان لديك أي استفسار يسعدنا تواصلك معنا مباشرة.'
          : 'This order was cancelled. Please contact our support if you need any assistance.';
      default:
        return isAr
          ? 'تم تسجيل طلبك بنجاح وسيقوم فريقنا بمراجعته وتجهيزه للشحن بأسرع وقت.'
          : 'Your order was placed successfully.';
    }
  }

  getStatusLabel(status?: string): string {
    if (!status) return this.languageService.currentLang === 'ar' ? 'تم تأكيد الطلب' : 'Order Placed';
    const isAr = this.languageService.currentLang === 'ar';
    switch (status.toLowerCase()) {
      case 'pending': return isAr ? 'تم التأكيد' : 'Confirmed';
      case 'processing': return isAr ? 'جاري التجهيز' : 'Processing';
      case 'shipped': return isAr ? 'تم الشحن' : 'Shipped';
      case 'delivered': return isAr ? 'تم التسليم' : 'Delivered';
      case 'cancelled': return isAr ? 'ملغي' : 'Cancelled';
      default: return status;
    }
  }

  getPaymentMethodLabel(method?: string): string {
    const isAr = this.languageService.currentLang === 'ar';
    if (method === 'cod') return isAr ? 'الدفع نقداً عند الاستلام (COD)' : 'Cash On Delivery (COD)';
    if (method === 'card') return isAr ? 'بطاقة بنكية (فيزا / ماستركارد)' : 'Credit / Debit Card';
    return method ?? (isAr ? 'الدفع عند الاستلام' : 'Cash on Delivery');
  }

  getPaymentStatusLabel(status?: string): string {
    const isAr = this.languageService.currentLang === 'ar';
    if (status === 'paid') return isAr ? 'مدفوع إلكترونياً' : 'Paid';
    return isAr ? 'يُدفع عند الاستلام' : 'Cash upon Delivery';
  }

  getProductName(item: OrderItem): string {
    if (!item) return 'Vitatrex';
    if (item.itemType === 'OFFER' && item.offerTitle) {
      return item.offerTitle;
    }
    if (item.offer && typeof item.offer === 'object' && item.offer.title) {
      return item.offer.title;
    }
    if (item.offerTitle) {
      return item.offerTitle;
    }
    if (typeof item.product === 'object' && item.product && (item.product as Product).name) {
      return (item.product as Product).name;
    }
    return 'Vitatrex Vitamin Gummies';
  }

  getProductImage(item: OrderItem): string {
    if (!item) return 'assets/images/hero-fallback.webp';
    let rawUrl = '';
    if (item.itemType === 'OFFER' && item.offerImage) {
      rawUrl = item.offerImage;
    } else if (item.offer && typeof item.offer === 'object' && item.offer.image) {
      rawUrl = item.offer.image;
    } else if (item.offerImage) {
      rawUrl = item.offerImage;
    } else if (typeof item.product === 'object' && item.product && (item.product as Product).image) {
      rawUrl = (item.product as Product).image;
    }
    if (!rawUrl) return 'assets/images/hero-fallback.webp';
    const trimmed = rawUrl.trim();
    if (trimmed.startsWith('http') || trimmed.startsWith('blob:') || trimmed.startsWith('assets/')) {
      return trimmed;
    }
    if (trimmed.startsWith('/uploads')) {
      return `${environment.mediaBaseUrl}${trimmed}`;
    }
    if (trimmed.startsWith('uploads')) {
      return `${environment.mediaBaseUrl}/${trimmed}`;
    }
    return trimmed;
  }

  getEstimatedDelivery(createdAt?: string): string {
    if (!createdAt) return this.languageService.currentLang === 'ar' ? 'خلال 2 - 4 أيام عمل' : 'Within 2-4 business days';
    const date = new Date(createdAt);
    const minDate = new Date(date);
    minDate.setDate(date.getDate() + 2);
    const maxDate = new Date(date);
    maxDate.setDate(date.getDate() + 4);

    const locale = this.languageService.currentLang === 'ar' ? 'ar-EG' : 'en-US';
    const options: Intl.DateTimeFormatOptions = {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    };

    try {
      return `${minDate.toLocaleDateString(locale, options)} - ${maxDate.toLocaleDateString(locale, options)}`;
    } catch {
      return this.languageService.currentLang === 'ar' ? 'خلال 2 - 4 أيام عمل' : 'Within 2-4 business days';
    }
  }

  /**
   * Confirms the order by constructing a pre-filled WhatsApp message URL
   * targeting phone number 201043674944 with full order summary details
   * (Items, Total Amount, Customer Name, Phone, Address) and opens via window.open.
   */
  confirmOrder(): void {
    if (this.order) {
      this.confirmOrderViaWhatsApp(this.order);
      return;
    }

    // Fallback if order object is still loading or not populated yet
    const waNumber = STORE_WA_NUMBER; // 201043674944
    const message = `🌿 *VitaTrex | تأكيد طلب جديد*\n────────────────\n🆔 *رقم الطلب:* #${this.orderNumber || ''}\n_أود تأكيد طلبي والمتابعة معكم._`;
    const url = `https://wa.me/${waNumber}?text=${encodeURIComponent(message)}`;
    try {
      const win = window.open(url, '_blank');
      if (!win || win.closed || typeof win.closed === 'undefined') {
        window.location.href = url;
      }
    } catch {
      window.location.href = url;
    }
  }

  /** Opens a pre-filled WhatsApp order confirmation message with full order breakdown in a new tab. */
  confirmOrderViaWhatsApp(order: Order | null): void {
    if (!order) return;

    // Format line items (name and quantity)
    const items = (order.items || []).map((item) => ({
      name: this.getProductName(item),
      quantity: item.quantity || 1,
    }));

    // Composite full delivery address
    const fullAddress = [
      order.customer?.address,
      order.customer?.governorate || order.customer?.city,
    ]
      .filter(Boolean)
      .join(' - ');

    const url = generateWhatsAppLink({
      orderId: order.orderNumber,
      customerName: order.customer?.name || '',
      phone: order.customer?.phone || '',
      address: fullAddress,
      items,
      totalAmount: order.totalAmount,
      paymentMethod: this.getPaymentMethodLabel(order.paymentMethod),
    });

    try {
      const win = window.open(url, '_blank');
      if (!win || win.closed || typeof win.closed === 'undefined') {
        window.location.href = url;
      }
    } catch (err) {
      console.error('Failed to open WhatsApp URL:', err);
      window.location.href = url;
    }
  }

  /** Backwards compatibility helper for simple order inquiries. */
  getWhatsAppLink(orderNumber: string): string {
    return generateWhatsAppLink(
      orderNumber,
      this.order?.totalAmount || 0,
      this.order?.customer?.name || ''
    );
  }

  getSubtotal(order: Order): number {
    if (typeof order.subtotal === 'number') {
      return order.subtotal;
    }
    return order.items.reduce((sum, item) => sum + (item.price * item.quantity), 0);
  }

  getShippingCost(order: Order): number {
    if (typeof order.shippingFee === 'number') {
      return order.shippingFee;
    }
    const sub = this.getSubtotal(order);
    const totalDiscounts = (order.autoOfferDiscount || 0) + (order.discountAmount || 0);
    const netSub = Math.max(0, sub - totalDiscounts);
    return order.totalAmount > netSub ? (order.totalAmount - netSub) : 0;
  }

  trackByItemIndex(index: number): number {
    return index;
  }
}

