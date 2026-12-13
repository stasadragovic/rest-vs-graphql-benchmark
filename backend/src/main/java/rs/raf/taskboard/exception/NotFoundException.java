package rs.raf.taskboard.exception;

public class NotFoundException extends RuntimeException {

    public NotFoundException(String entity, Long id) {
        super(entity + " " + id + " not found");
    }

    // Za veze sa složenim ključem (npr. članstvo = projekat + korisnik)
    public NotFoundException(String message) {
        super(message);
    }
}