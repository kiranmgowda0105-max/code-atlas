package com.unibank.service;

import com.unibank.model.Account;
import com.unibank.repository.AccountRepository;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.Mockito.*;

class AccountServiceTest {

    @Test
    void debitRejectsFrozenAccount() {
        AccountRepository repo = mock(AccountRepository.class);
        Account frozen = new Account();
        frozen.setStatus("F");
        frozen.setBalance(new BigDecimal("100"));
        when(repo.findByIdForUpdate("A1")).thenReturn(Optional.of(frozen));
        AccountService service = new AccountService(repo, mock(FraudCheckService.class), mock(NotificationService.class));
        assertThrows(IllegalStateException.class, () -> service.debit("A1", BigDecimal.TEN, "T1"));
    }
}
