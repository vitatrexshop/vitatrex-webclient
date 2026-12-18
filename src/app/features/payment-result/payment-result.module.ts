import { NgModule } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Routes } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { PaymentResultComponent } from './payment-result.component';

const routes: Routes = [
  {
    path: 'success',
    component: PaymentResultComponent,
    data: { resultType: 'success' }
  },
  {
    path: 'failed',
    component: PaymentResultComponent,
    data: { resultType: 'failed' }
  }
];

@NgModule({
  declarations: [PaymentResultComponent],
  imports: [CommonModule, TranslateModule, RouterModule.forChild(routes)],
  exports: [PaymentResultComponent]
})
export class PaymentResultModule {}
