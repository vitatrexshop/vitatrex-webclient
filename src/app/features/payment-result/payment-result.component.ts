import { Component, OnInit, ChangeDetectionStrategy, ChangeDetectorRef, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-payment-result',
  templateUrl: './payment-result.component.html',
  styleUrls: ['./payment-result.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentResultComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  resultType: 'success' | 'failed' = 'success';
  orderNumber = '';
  transactionId = '';
  status = '';

  constructor(
    private readonly route: ActivatedRoute,
    private readonly router: Router,
    private readonly cdr: ChangeDetectorRef,
    private readonly titleService: Title,
    private readonly translate: TranslateService
  ) {}

  ngOnInit(): void {
    this.resultType = this.route.snapshot.data['resultType'] ?? 'success';

    const qp = this.route.snapshot.queryParams;
    this.orderNumber = qp['orderReference'] || qp['orderId'] || qp['merchantOrderId'] || '';
    this.transactionId = qp['transactionId'] || qp['kashierTxnId'] || '';
    this.status = qp['orderStatus'] || (this.resultType === 'success' ? 'SUCCESS' : 'FAILED');

    this.updateTitle();
    this.translate.onLangChange
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.updateTitle();
        this.cdr.markForCheck();
      });

    this.cdr.markForCheck();
  }

  private updateTitle(): void {
    const key =
      this.resultType === 'success'
        ? 'PAYMENT_RESULT.SUCCESS_PAGE_TITLE'
        : 'PAYMENT_RESULT.FAILED_PAGE_TITLE';
    this.titleService.setTitle(this.translate.instant(key));
  }

  trackOrder(): void {
    if (this.orderNumber) {
      this.router.navigate(['/order-success', this.orderNumber]);
    } else {
      this.router.navigate(['/track-order']);
    }
  }

  retryCheckout(): void {
    this.router.navigate(['/checkout']);
  }

  goToShop(): void {
    this.router.navigate(['/shop']);
  }
}
