package rs.raf.taskboard.exception;

// Zahtev je ispravan, ali krši pravilo domena (npr. zaduženi nije član projekta)
public class BusinessRuleException extends RuntimeException {

    public BusinessRuleException(String message) {
        super(message);
    }
}
