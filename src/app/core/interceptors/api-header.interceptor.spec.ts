import { HTTP_INTERCEPTORS, HttpClient, HttpHeaders } from '@angular/common/http';
import { HttpClientTestingModule, HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { LanguageCode, LanguageService } from '../services/language.service';
import { ApiHeaderInterceptor } from './api-header.interceptor';

class MockLanguageService {
  private readonly _lang$ = new BehaviorSubject<LanguageCode>('ar');
  readonly currentLang$ = this._lang$.asObservable();
  get currentLang(): LanguageCode {
    return this._lang$.value;
  }
  setLanguage(lang: LanguageCode): void {
    this._lang$.next(lang);
  }
}

describe('ApiHeaderInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let langService: MockLanguageService;

  beforeEach(() => {
    langService = new MockLanguageService();
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [
        { provide: LanguageService, useValue: langService },
        { provide: HTTP_INTERCEPTORS, useClass: ApiHeaderInterceptor, multi: true },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('attaches Accept-Language matching active LanguageService and updates dynamically', () => {
    http.get('/api/v1/products').subscribe();
    const req1 = httpMock.expectOne('/api/v1/products');
    expect(req1.request.headers.get('Accept-Language')).toBe('ar');
    expect(req1.request.headers.get('Content-Type')).toBe('application/json');
    req1.flush([]);

    langService.setLanguage('en');
    http.get('/api/v1/products').subscribe();
    const req2 = httpMock.expectOne('/api/v1/products');
    expect(req2.request.headers.get('Accept-Language')).toBe('en');
    req2.flush([]);
  });

  it('preserves an explicit Content-Type header when already set', () => {
    http
      .post('/api/v1/upload', 'raw', {
        headers: new HttpHeaders({ 'Content-Type': 'text/plain' }),
      })
      .subscribe();

    const req = httpMock.expectOne('/api/v1/upload');
    expect(req.request.headers.get('Content-Type')).toBe('text/plain');
    expect(req.request.headers.get('Accept-Language')).toBe('ar');
    req.flush({});
  });
});
