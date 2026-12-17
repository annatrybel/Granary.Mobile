import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { SearchBarComponent } from './search-bar.component';

describe('SearchBarComponent', () => {
  it('emits changed and submitted values', () => {
    const fixture = TestBed.createComponent(SearchBarComponent);
    const valueChanges: string[] = [];
    const submitted: string[] = [];
    fixture.componentInstance.valueChange.subscribe(value => valueChanges.push(value));
    fixture.componentInstance.submitted.subscribe(value => submitted.push(value));
    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector('input') as HTMLInputElement;
    input.value = 'oat milk';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(valueChanges).toEqual(['oat milk']);
    expect(submitted).toEqual(['oat milk']);
  });

  it('emits an empty value when the clear button is clicked', () => {
    const fixture = TestBed.createComponent(SearchBarComponent);
    fixture.componentRef.setInput('value', 'oat milk');
    const valueChanges: string[] = [];
    fixture.componentInstance.valueChange.subscribe(value => valueChanges.push(value));
    fixture.detectChanges();

    fixture.nativeElement.querySelector('button').click();

    expect(valueChanges).toEqual(['']);
  });
});
