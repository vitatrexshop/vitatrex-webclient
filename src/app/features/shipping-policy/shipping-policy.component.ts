import { Component, OnInit, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { TranslateService } from '@ngx-translate/core';
import {
  SUPPORT_PHONE_DISPLAY,
  SUPPORT_PHONE_TEL,
  SUPPORT_WHATSAPP_URL,
} from '../../core/utils/whatsapp.util';

@Component({
  selector: 'app-shipping-policy',
  templateUrl: './shipping-policy.component.html',
  styleUrls: ['./shipping-policy.component.scss'],
})
export class ShippingPolicyComponent implements OnInit {
  private readonly titleService = inject(Title);
  readonly translate = inject(TranslateService);

  readonly emailAddress = 'vitatrexshop@gmail.com';
  readonly supportPhone = SUPPORT_PHONE_DISPLAY;
  readonly supportPhoneTel = SUPPORT_PHONE_TEL;
  readonly supportWhatsappUrl = SUPPORT_WHATSAPP_URL;

  ngOnInit(): void {
    this.updateTitle();
    this.translate.onLangChange.subscribe(() => {
      this.updateTitle();
    });
  }

  private updateTitle(): void {
    this.translate.get('SHIPPING_POLICY.PAGE_TITLE').subscribe((title: string) => {
      this.titleService.setTitle(title || 'سياسة التسليم والشحن والتوصيل | فيتاتريكس');
    });
  }
}
